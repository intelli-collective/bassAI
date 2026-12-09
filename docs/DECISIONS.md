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
