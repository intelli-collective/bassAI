# Integration points

Tick each box when the pass test passes. Note the result and date.

## I0 Contracts freeze · all
- [x] `contracts/analysis.schema.json` v1 agreed (M1)
- [x] Firestore model `contracts/firestore-model.md` agreed (M3)
- [x] Storage paths and API routes agreed (M2, all)
- [x] Fixtures and seed data committed
- [x] Generated types committed (`scripts/gen_types.sh`)
- [x] **Pass:** every member runs their slice locally on fixtures and seed
- Result 2026-12-10: `pytest tests engine` 71 passed with `MOCK_AI=true`; CI runs it on every PR.

## I1 Shared deploy · M2 leads
- [ ] Cloud Run service deployed with `MOCK_AI=true`
- [ ] Web app on Firebase Hosting
- [ ] Seed loaded into the shared project
- [ ] **Pass:** sign-in works; seeded project visible on every route
- Result 2026-12-10: not deployed. Cloud Run and Cloud Storage need the Blaze plan. Demo runs on the Firebase emulators (`docs/LOCAL_DEV.md`); deploy after submission with `docs/DEPLOY.md`.

## I2 Real AI swap · M1 + M2 (+ M4)
- [ ] `/process` runs the real engine
- [ ] `/reports` runs the real engine
- [ ] **Pass:** 3 real videos produce items with frames; one report generated
- Fallback: keep mock for the demo flow; switch to voice plus photos

## I3 End to end · all
- [x] Two supervisors' videos → review → confirm → merged diary → PDF → WhatsApp link → pay sheet
- Result 2026-12-10: passes on the Firebase emulators with `MOCK_AI=true` (`tests/emulator/test_two_supervisors.py`, in CI). PDF is the browser's Print / Save as PDF.
- [ ] **Pass:** full chain on the deployed app (emulators only until Blaze; see I1)
- Fallback: cut P1 items; fix only the P0 path on Wed

## I4 Feature freeze · all
- [ ] Evaluation run, numbers recorded
- [ ] **Pass:** demo path stable 3 times in a row
- After this: bug fixes only

## I5 Submission · M4 leads
- [ ] Template complete
- [ ] Demo video (3 minutes or less)
- [x] Public repo, README, architecture diagram
- [ ] Antigravity screenshot, Gemini credits claimed, `AI_TOOLS.md`
- [ ] **Pass:** submitted and confirmation received
