# Contracts

The only shared surface between slices. Frozen at I0 (Sun 6 Dec, 4 PM). Changes follow `AGENTS.md` section 5.

| Contract | File | Owner |
| --- | --- | --- |
| C1 AI engine interface | `engine-interface.md` | M1 |
| C2 Analysis JSON schema | `analysis.schema.json` | M1 |
| C3 Firestore data model | `firestore-model.md` | M3 |
| C4 Storage paths | `storage-paths.md` | M2 |
| C5 Cloud Run API | `api.md` | each route's slice |
| C6 Roles | `roles.md` | M3 |

`fixtures/` holds sample engine outputs used by `MOCK_AI=true`. `seed/` holds the demo project loaded by `scripts/seed.py`.
