# S3 Records status
Owner: M3 · Last updated: 2026-12-07 09:45

## Done
- `/captures/{pid}/{cid}/confirm` — attendance, defects open/fixed, equipment, audit log
- `/projects/{pid}/paysheet` — code-computed pay, audit log
- Review screen (`web/src/review/ReviewPage.tsx`) — list ready captures, items with frames, confirm/edit/reject
- Admin unlock endpoint `/captures/{pid}/{cid}/admin-unlock` — engineer/admin override
- Seed script (`scripts/seed.py`) — loads demo project, zones, workers, equipment, defects
- Firestore rules (`firestore.rules`) — role-based access for S3 collections
- Storage rules (`storage.rules`) — capture/report access

## In progress
- Contract C3/C6 alignment check

## Next
- Verify C3 (firestore-model.md) matches actual collections
- Verify C6 (seed fixtures) matches seed script
- End-to-end test: capture → process → review → confirm → paysheet

## Blocked on
- S2: capture upload + process working for integration test
- S1: analysis schema (C2) for item types

## Contract changes requested
- C3: add `vocabulary` field to `projects/{pid}` (engine context)