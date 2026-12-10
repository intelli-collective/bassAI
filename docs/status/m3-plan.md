# M3 (S3 Records) Work Plan

> Historical: this was M3's starting plan. All P0 items here are done; see `docs/status/s3-records.md` for the current state.

## Scope (from AGENTS.md)
- `api/routers/records.py` — `/confirm`, `/paysheet` (done)
- `api/common/` — auth, audit, db, context
- `web/src/review/` — ReviewPage.tsx (needs completion)
- `firestore.rules`, `storage.rules` — S3 data rules
- `scripts/seed.py`, `contracts/seed/` — demo seed data
- `docs/status/s3-records.md` — status file

## Current State
- [x] `/captures/{pid}/{cid}/confirm` — attendance, defects open/fixed, equipment, audit log
- [x] `/projects/{pid}/paysheet` — code-computed pay, audit log
- [ ] Review screen (confirm/edit/reject items with frames)
- [ ] Roles & rules (Firestore rules for S3 collections)
- [ ] Seed script (projects, zones, workers, dailyRates)
- [ ] Admin unlock (engineer override)
- [ ] Contract C3/C6 alignment (firestore-model.md, seed/)

## Plan

### Phase 1: Review Screen (P0)
- [ ] Complete `web/src/review/ReviewPage.tsx` — list items with frames, confirm/edit/reject actions, call `/confirm`
- [ ] Add frame display from Storage (item.framePath)
- [ ] Handle editedData for attendance/defect edits

### Phase 2: Seed & Rules (P0)
- [ ] Write `scripts/seed.py` — demo project, zones, workers with dailyRate, sample captures
- [ ] Update `contracts/seed/` fixtures
- [ ] Write `firestore.rules` for S3 collections (attendance, defects, equipment, paySheets, auditLog)
- [ ] Write `storage.rules` for evidence frames

### Phase 3: Admin Unlock & Audit (P0)
- [ ] Add admin/engineer role check in `api/common/auth.py`
- [ ] Implement admin unlock endpoint (override rejected items)
- [ ] Verify audit.log called on all record writes

### Phase 4: Contract Alignment
- [ ] Align C3 (firestore-model.md) with actual collections
- [ ] Align C6 (seed) with seed script
- [ ] Request contract changes if needed (add to status file)

### Phase 5: Testing & Status
- [ ] Test end-to-end: capture → process → review → confirm → paysheet
- [ ] Update `docs/status/s3-records.md` with Done/In progress/Next

## Blockers
- Need C4 (S2) capture upload + process working for integration test
- Need C2 (S1) analysis schema for item types