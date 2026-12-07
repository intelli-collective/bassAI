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
