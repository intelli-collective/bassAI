# C5 Cloud Run API

One FastAPI service (`api/`). Every route needs `Authorization: Bearer <Firebase ID token>`. Every response is:

```json
{ "ok": true, "data": {}, "error": null }
```

Error: `{ "ok": false, "data": null, "error": { "code": "string", "message": "string" } }`.

| Method and path | Owner | Body | Does | Returns `data` |
| --- | --- | --- | --- | --- |
| `GET /health` | S2 | | Liveness | `{ "mock_ai": bool }` |
| `POST /captures/{pid}/{cid}/process` | S2 | | Status `processing`, runs `analyze()`, writes items, cuts frames, status `ready` | `{ "status", "itemCount" }` |
| `POST /captures/{pid}/{cid}/confirm` | S3 | `{ "items": [{ "itemId", "reviewState", "editedData"? }] }` | Applies review: attendance, defects, equipment, audit; status `confirmed` | `{ "attendance", "defectsOpened", "defectsFixed" }` |
| `POST /captures/{pid}/{cid}/admin-unlock` | S3 | `{ "items": [{ "itemId", "reviewState", "editedData"? }] }` | Engineer/admin override: same as confirm but requires engineer/admin role | `{ "attendance", "defectsOpened", "defectsFixed" }` |
| `POST /projects/{pid}/paysheet?week=YYYY-MM-DD` | S3 | | Builds the week's pay sheet by code | `{ "weekId", "total" }` |
| `POST /projects/{pid}/reports` | S4 | `{ "date", "audience", "language" }` | Merges the day, writes the report and PDF | `{ "reportId", "pdfPath" }` |
| `POST /projects/{pid}/reports/{rid}/approve` | S4 | none | Engineer signs off the report (C6 "approve the diary"); audited; a second call keeps the first sign-off | `{ "reportId", "approvedBy", "approvedAt" }` |
| `POST /projects/{pid}/alerts/run` | S2 | `{ "date" }` | Idle-equipment rule (rented, unused 3+ days) | `{ "alerts": [ ... ] }` |
| `GET /projects/{pid}/workers/{wid}/message?week=&lang=` | S4 | | WhatsApp text and wa.me link. Optional `lang` = `si` (default) or `en` | `{ "text", "link" }` |

Long work runs inside the request for the hackathon (Cloud Run timeout 300 s). Clients watch `captures/{cid}.status` in Firestore.
