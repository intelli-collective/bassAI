# Integration points

Tick each box when the pass test passes. Note the result and date.

## I0 Contracts freeze · Sun 6 Dec, 4 PM · all
- [ ] `contracts/analysis.schema.json` v1 agreed (M1)
- [ ] Firestore model `contracts/firestore-model.md` agreed (M3)
- [ ] Storage paths and API routes agreed (M2, all)
- [ ] Fixtures and seed data committed
- [ ] Generated types committed (`scripts/gen_types.sh`)
- [ ] **Pass:** every member runs their slice locally on fixtures and seed

## I1 Shared deploy · Sun 6 Dec, 11 PM · M2 leads
- [ ] Cloud Run service deployed with `MOCK_AI=true`
- [ ] Web app on Firebase Hosting
- [ ] Seed loaded into the shared project
- [ ] **Pass:** sign-in works; seeded project visible on every route

## I2 Real AI swap · Tue 8 Dec, 6 PM · M1 + M2 (+ M4)
- [ ] `/process` runs the real engine
- [ ] `/reports` runs the real engine
- [ ] **Pass:** 3 real videos produce items with frames; one report generated
- Fallback: keep mock for the demo flow; switch to voice plus photos

## I3 End to end · Tue 8 Dec, 9 PM · all
- [ ] Two supervisors' videos → review → confirm → merged diary → PDF → WhatsApp link → pay sheet
- [ ] **Pass:** full chain on the deployed app
- Fallback: cut P1 items; fix only the P0 path on Wed

## I4 Feature freeze · Wed 9 Dec, 2 PM · all
- [ ] Evaluation run, numbers recorded
- [ ] **Pass:** demo path stable 3 times in a row
- After this: bug fixes only

## I5 Submission · Thu 10 Dec, 6 PM · M4 leads
- [ ] Template complete
- [ ] Demo video (3 minutes or less)
- [ ] Public repo, README, architecture diagram
- [ ] Antigravity screenshot, Gemini credits claimed, `AI_TOOLS.md`
- [ ] **Pass:** submitted and confirmation received
