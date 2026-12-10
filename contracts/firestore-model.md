# C3 Firestore data model (owner M3)

All paths are under `projects/{pid}`. IDs: workers `W-01`, zones `Z-01`, equipment `E-01`, defects `D-001`.

| Path | Fields | Written by |
| --- | --- | --- |
| `projects/{pid}` | name, location, members `{uid: role}`, vocabulary `string[]`, createdAt; optional milestones [{id, name, zoneId, due, doneAt}] (owner plan, read by S4) | S3 |
| `zones/{zoneId}` | name, qrValue (`baas:{pid}:{zoneId}`) | S3 |
| `workers/{workerId}` | name, aliases [], trade, dailyRate (LKR), phone (E.164), active | S3 |
| `equipment/{equipId}` | name, ownership (`owned` \| `rented`), dailyRate (LKR), lastUsedDate | S3 |
| `captures/{cid}` | zoneId, supervisorUid, date (YYYY-MM-DD), videoPath, status, error, aiOutput (C2), createdAt, updatedAt | S2 (S3 sets `confirmed`) |
| `captures/{cid}/items/{itemId}` | type (`work` \| `defect` \| `previous_defect` \| `attendance` \| `material` \| `equipment` \| `task`), data (C2 item), source, confidence, timestamp, framePath, reviewState, editedData | S2 creates; S3 sets reviewState, editedData |
| `defects/{defectId}` | zoneId, description, status (`open` \| `fixed`), assignedWorkerId, photos [{captureId, framePath, date}], openedAt, fixedAt | S3 |
| `attendance/{date}_{workerId}` | workerId, date, status (`full_day` \| `half_day` \| `absent`), captureId, confirmedBy | S3 |
| `paySheets/{weekId}` | weekStart, rows [{workerId, fullDays, halfDays, days, rate, amount}], total, generatedAt, generatedBy | S3 |
| `reports/{reportId}` | date, audience (`engineer` \| `owner`), language (`en` \| `si`), markdown, pdfPath, createdAt, approvedBy? (uid), approvedAt?; optional snapshot (counts by code), decisions (owner suggestions, number-guarded) | S4 |
| `alerts/{alertId}` | kind (`idle_equipment` \| `weather`), refId, message, createdAt, dismissed | S4 |
| `auditLog/{id}` | actorUid, action, target (path), before, after, at | S3 helper, called by all routes |

## State machines

- Capture `status`: `uploaded` → `processing` → `ready` → `confirmed`; any → `failed` (with `error`); `failed` → `processing` on retry.
- Item `reviewState`: `pending` → `confirmed` \| `edited` \| `rejected`. Items with `source: ai_observed` start `pending` and are never auto-confirmed.

## Pay rule (code, never AI)

`days = fullDays + 0.5 * halfDays`; `amount = days * dailyRate`. Only `attendance` docs confirmed by a supervisor count.
