# Decisions

Append-only. Newest at the bottom. Format: `## YYYY-MM-DD · title` then Decision, Why, Who.

## 2026-12-07 · Keep the walkthrough upload on the C4 MP4 path

Decision: Record MP4 where supported and offer an MP4 picker for the fixture flow. Use the existing Storage object path and Firestore status listener.

Why: Browser recording formats vary. The picker keeps the Slice 1 path usable without changing the shared contract or sending WebM under an MP4 filename.

Who: M2.

## 2026-12-07 · Use Firebase email actions for password recovery

Decision: Use the existing Firebase Auth instance and serve the branded email action handler at `/reset-password`. The branded route handles password resets. Keep the Firebase-hosted email handler until the team confirms all enabled email action modes are supported, because the custom action URL applies to every email template. Google sign-in is enabled only when its Firebase provider is enabled and `VITE_ENABLE_GOOGLE_AUTH=true` is set at build time.

Why: The app can use the existing seeded credentials and hosted auth infrastructure while keeping password reset codes and password policy in Firebase.

Who: M2.

## 2026-12-07 · Keep S1 "did you mean" hints in `unmatched_names` and use ADK with direct fallback

Decision: Keep `contracts/analysis.schema.json` at `v1.0.0` and format RapidFuzz roster suggestions directly inside `unmatched_names` strings (e.g. `Saman (did you mean: Chamara (W-05)?)`). Run `engine.analyze()` via Google ADK `SequentialAgent` (`site_analyst` -> `verifier`) when `USE_ADK=true`, automatically falling back to `pipeline.analyze_direct()` on ADK orchestration errors while propagating `EngineError` directly.

Why: Avoids breaking S2/S3/S4 schemas before integration and ensures `/captures/{pid}/{cid}/process` never stalls if ADK encounters a runtime issue.

Who: M1.

## 2026-12-09 · Apply S3 review decisions and record changes together

Decision: Commit the review, its official record changes, and the audit entries in one Firestore transaction. Use the existing admin unlock route for engineer and admin corrections to confirmed captures. Keep the original finding available when an edit is saved.

Why: A failed review can be retried without partial writes. Corrections update the official records used for pay, defect tracking, and equipment alerts.

Who: M3.

## 2026-12-08 · Reporter checks every number and falls back to code-written text

Decision: `engine/reporter` gives Gemini only code-computed facts (counts, days, rates, amounts). A number guard rejects any output containing a number that is not in the facts, retries once with feedback, then uses a code-written template. Gemini failures also use the template. Video timestamps are removed from the report facts so their digits cannot pass the check. Reports are built only from confirmed or edited items. PDF is browser print; `pdfPath` stays null.

Why: Pay and counts must never come from the model, and the demo must not break if Gemini is slow or out of quota.

Who: M4.

## 2026-12-08 · Output language chosen by the user; optional `lang` on the worker message route

Decision: The app's screens stay English. On first opening the dashboard, the user picks the output language (English or Sinhala) for reports, WhatsApp messages and pay slips; it is stored per browser and changeable from the dashboard header. `GET /projects/{pid}/workers/{wid}/message` takes an optional `lang` (`si` default, `en`), so existing callers are unchanged. Added after the I3 contract freeze as an optional, backward-compatible parameter on an S4-owned route; team informed.

Why: Engineers and owners may not read Sinhala; workers often prefer it. The user, not the code, should choose.

Who: M4.

## 2026-12-09 · Owner insights: report snapshot, AI decisions and optional milestones

Decision: `POST /projects/{pid}/reports` also stores `snapshot` (zone states, attendance counts, short materials, idle rented equipment, open defects; all computed by code) and, for owner reports, `decisions` (2–3 suggested actions from `engine.reporter.owner_decisions`, number-guarded with a code template fallback). Owners can't read capture items, so their Insights page reads these report fields. Milestones are an optional, read-only `milestones` array on the project doc (`name`, `zoneId`, `due`, `doneAt`), added by the admin in Firebase for now. All additions are optional fields; no existing field changes.

Why: The owner needs a decision-ready view against targets without access to raw site records or worker pay.

Who: M4 (milestones field needs M3's OK as C3 owner).

## 2026-12-09 · MOCK_AI outputs come from real records; Sinhala font bundled

Decision: With `MOCK_AI=true`, `/reports` and `/workers/{wid}/message` use the S4 code templates on the real confirmed records and pay rows (in the chosen language) instead of the fixed fixtures, which always returned one English report and one worker's message. Real-AI behaviour is unchanged. Noto Sans Sinhala (OFL) is bundled in `web/src/dashboard/fonts/` instead of a Google Fonts import.

Why: Demo and testing must show the actual data and the chosen language, online or offline.

Who: M4.

## 2026-12-09 · One language switch for screens and outputs; sidebar navigation

Decision: The language setting (English or Sinhala, in the sidebar, chosen on first open) now changes the S4 screens, the sidebar and the outputs (reports, WhatsApp, slips). Strings live in `web/src/shared/si.ts` keyed by the English text; `t()` in `shared/i18n.ts` falls back to English. Navigation moved to a left rail (`shared/AppShell.tsx`) as in FOUNDATIONS.md; the dashboard tab bar was removed. Styling stays Tailwind; CSS files hold only fonts, keyframes, print rules and drawn shapes.

Why: Users expected the whole app to follow the language choice; one menu instead of two.

Who: M4 (shared files are add-only; App.tsx change agreed with M2).

## 2026-12-10 · Zone QR with a manual fallback; capture ID in the URL

Decision: The capture flow starts by scanning the zone QR (`baas:{pid}:{zoneId}`), which must match the active project and an existing zone. The supervisor can always choose the zone from a list instead, so a damaged code or a blocked camera never stops a walk. The capture ID is kept in `/capture?captureId=`. Upload and analysis retries reuse it, and a refresh reopens it. Browsers that cannot record MP4 use the phone's camera app through a `capture` file input, so the C4 `video.mp4` path is unchanged.

Why: Supervisors on site lose signal and refresh pages. Recovery must never create a second capture or a second set of review items.

Who: M2.

## 2026-12-10 · Every API error uses the C5 envelope; stuck captures can be retried

Decision: `api/main.py` maps HTTP and validation errors to `{ ok: false, error: { code, message } }` (codes such as `unauthenticated`, `forbidden`, `not_found`, `conflict`, `invalid_request`). Shared `api()` resolves to the envelope for network failures and non-JSON replies instead of throwing. `/process` replaces a capture's items on retry, and may claim a capture still `processing` after 6 minutes, longer than one 300 s Cloud Run request.

Why: Screens showed only generic errors, retried captures kept stale items, and a lost instance left captures stuck with no retry.

Who: M2.

## 2026-12-10 · Defect memory sends each open defect's before photo

Decision: `api/common/context.py` gives the engine each open defect in the zone with `photo_uri = gs://<bucket>/<photos[0].framePath>` (C3 `photos[0]` is the photo the defect was opened with). Only the 5 most recently opened defects send a photo; all open defects are still listed by description. Seeded defects have no photo and stay text-only.

Why: The engine compares before and after photos (P1), but the API sent only id and description, so the comparison never saw an image. The cap keeps the extra image downloads well inside one `/process` request.

Who: M2, for M3 (team-assigned).

## 2026-12-10 · The engineer approves the diary

Decision: `POST /projects/{pid}/reports/{rid}/approve` (engineer or admin) sets optional `approvedBy` and `approvedAt` on the report and writes a `report:approve` audit entry. A second approval keeps the first sign-off. The report screen shows "Approved" or "Not approved yet", engineers get an "Approve diary" button, and the printed PDF says whether the engineer approved it. Add-only: C3 `reports` gains two optional fields, C5 gains one route. Reports stay visible before approval, so nothing that reads them changes.

Why: C6 (`contracts/roles.md`) gives the engineer the job "approve the diary", but nothing let them do it.

Who: M2, for M4 (team-assigned).

## 2026-12-10 · Gemini models and a backup when the main model is busy

Decision: default `GEMINI_MODEL=gemini-3.6-flash` and `GEMINI_MODEL_HARD=gemini-3.8-flash`. If the main model times out or returns 503 "high demand", the Site Analyst tries `GEMINI_MODEL_HARD` once before failing (quota and media errors still fail at once).

Why: a new AI Studio key has no `gemini-flash-latest` or 2.5 models (404), and on 2026-12-10 several flash models returned 503 for minutes at a time. A walkthrough should not fail because one model is overloaded.

Who: M2, for M1 (team-assigned).
