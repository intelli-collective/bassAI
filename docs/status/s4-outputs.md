# S4 Dashboard and outputs status
Owner: M4 (Madush) · Last updated: 2026-12-08 20:30

## Done
- Reports use only confirmed or edited review items (editedData wins); 404 `no_confirmed_captures` when a day has none.
- Reporter number guard (`engine/reporter/guard.py`): every number Gemini writes must exist in the facts; retry once, then a code-written fallback (`templates.py`). Also falls back if Gemini fails.
- WhatsApp message now includes the worker's confirmed tasks for the pay week; `alert_text` respects language.
- Dashboard (`/dashboard/*`, nested routes, role-aware tabs): site diary + report generation, report view with Print / Save as PDF (Sinhala font), defects list and before/after detail, pay sheet (calls S3 `/paysheet`) with WhatsApp preview, owner progress, alerts (calls S2 `/alerts/run`).
- Materials & equipment page: latest confirmed status per material (running low / out first, quantities as spoken), rented equipment idle days and idle rent by code. Pay page: hand-over total for the supervisor, Print and CSV export.
- Site progress board: each zone drawn as a floor of its block, status from confirmed work, hazard tape on floors with open defects (engineer, supervisor).
- Monthly pay slips per worker (sum of weekly pay sheets, printable, Sinhala/English).
- Output language (English or Sinhala) chosen on first open and switchable in the header; app screens stay English. Worker message route takes optional `lang` (contract note in DECISIONS).
- Motion: one lead motion (floors rise on the site board, once per session), press feedback, dialog and notice entrances, reduced-motion support.
- Owner Insights: on-track verdict, AI 'Decisions for you', milestones vs plan, defects trend, workers chart, zone states (report snapshot). Supervisor tabs: My walks, Tasks.
- Shared: role-based header and route guards (App.tsx + shared/AppShell.tsx), agreed with M2.
- Sidebar navigation; owner Insights with plan timeline and 4 charts; Sinhala font bundled; MOCK_AI reports and messages built from real records in the chosen language; 'Create owner summary' on Insights.
- Admin setup page (read-only for the demo): zones with printable QR codes, workers and rates, equipment with idle badge, team roles.
- Tests: `tests/test_s4_outputs.py` (MOCK_AI=true, no Firebase or Gemini).

## In progress
- Real-AI check of reports and Sinhala messages with M1 (I2).

## Next
- Run the full chain on the shared project: confirm → diary → print → pay → WhatsApp (I3).
- Demo video and submission (I5).

## Blocked on
- Confirmed captures on the shared project (waiting for S2 capture + S3 review).

## Contract changes requested
- C3: optional `snapshot`, `decisions` on reports (S4 collection); optional `milestones` on the project doc (M3 to confirm).
- C5: optional `lang` on GET /workers/{wid}/message (backward compatible, S4-owned route). Team to confirm.
- Added `qrcode.react` to `web/package.json` (shared file, agreed with M2).
