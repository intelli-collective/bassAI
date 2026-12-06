# AGENTS.md

Rules for every coding agent (Antigravity, Claude, Copilot, others) and every team member working in this repo. `CLAUDE.md` and any other agent rules file only point here.

## 1. Before you start a task

Read, in this order:

1. `docs/PROJECT.md`: scope and priorities (P0, P1, P2)
2. `docs/ARCHITECTURE.md`: system boundary
3. `contracts/`: the shapes you must follow
4. Your slice's status file in `docs/status/`
5. The last 10 entries of `docs/DECISIONS.md`

If you don't know which slice you're working in, ask the human. Do not guess.

## 2. Slices and the folders you may edit

| Slice | Owner | You may edit |
| --- | --- | --- |
| S1 AI engine | M1 | `engine/` except `engine/reporter/`, `docs/status/s1-engine.md` |
| S2 Capture and platform | M2 | `api/main.py`, `api/routers/process.py`, `api/routers/alerts.py`, `web/src/capture/`, `web/src/shared/` (add-only after I0), `Dockerfile`, `firebase.json`, `.github/`, `docs/status/s2-capture.md` |
| S3 Records | M3 | `api/routers/records.py`, `api/common/`, `web/src/review/`, `firestore.rules`, `storage.rules`, `scripts/seed.py`, `contracts/seed/`, `docs/status/s3-records.md` |
| S4 Dashboard and outputs | M4 | `engine/reporter/`, `api/routers/outputs.py`, `web/src/dashboard/`, `web/src/admin/`, `docs/status/s4-outputs.md` |

Never edit another slice's folders. Never edit `contracts/` unless you are that contract's owner and the change followed section 5.

## 3. Hard rules

- Only code inside `engine/` calls Gemini (S1 for video analysis, S4 in `engine/reporter/` for wording). Everything else calls engine functions (C1).
- Only S3 writes official records: attendance, defects, pay sheets, audit log.
- Pay and quantities are computed by code, never by the model.
- Every change to an official record writes an audit entry (`api/common/audit.py`).
- AI-observed safety issues describe site conditions and are never tied to a named worker.
- Use `MOCK_AI=true` unless you are working on S1.
- Types come from `contracts/analysis.schema.json` through `scripts/gen_types.sh`. Never hand-write a contract shape.
- No secrets in the repo. Use `.env` (local) or Secret Manager (Cloud Run).
- No real worker video, names or phone numbers in the repo. Test data only, with consent.

## 4. After you finish a task

1. Update your slice's status file (section 6 format). Keep it short. Replace old "In progress" lines; don't keep a diary.
2. If you made a design choice others should know, append an entry to `docs/DECISIONS.md`.
3. If you need a contract change, add it under "Contract changes requested" in your status file and tell the human. Don't make the change.
4. Commit with Conventional Commits, scope = your slice (section 7).

## 5. Contract changes

| Change | Allowed? |
| --- | --- |
| Add an optional field | Contract owner only; bump `version` in the schema; note it in `docs/DECISIONS.md`; update fixtures in the same commit |
| Rename or remove a field, route or status value | Contract owner, after every consuming slice's owner agrees |
| Any contract change after I3 (Tue 8 Dec, 9 PM) | Not allowed |
| Any new feature after I4 (Wed 9 Dec, 2 PM) | Not allowed; bug fixes only |

Contract owners: C1, C2 = M1 (reporter functions in C1 = M4) · C3, C6 = M3 · C4 = M2 · C5 = each route's slice owner.

## 6. Status file format

```markdown
# S<n> <name> status
Owner: <name> · Last updated: <YYYY-MM-DD HH:MM>

## Done
- ...
## In progress
- ...
## Next
- ...
## Blocked on
- <what> (waiting for <who>)
## Contract changes requested
- <contract>: <change> (why)
```

## 7. Commits

Format: `type(scope): summary` in the imperative, 72 characters at most.

- Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`, `build`, `ci`
- Scopes: `s1-engine`, `s2-capture`, `s3-records`, `s4-outputs`, `contracts`, `shared`, `infra`, `docs`
- One logical change per commit. A status update can ride in the same commit as the work it describes.

The commit-msg hook (commitlint) rejects anything else.

## 8. Branches

- One branch per slice: `s1-engine`, `s2-capture`, `s3-records`, `s4-outputs`.
- Merge to `main` at least once a day through a PR (template in `.github/`). `main` must always build.
- Rebase on `main` before opening a PR. If you hit a conflict in another slice's folder, stop and ask the human.
