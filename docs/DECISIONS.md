# Decisions

Append-only. Newest at the bottom. Format: `## YYYY-MM-DD · title` then Decision, Why, Who.

## 2026-12-07 · Keep the walkthrough upload on the C4 MP4 path

Decision: Record MP4 where supported and offer an MP4 picker for the fixture flow. Use the existing Storage object path and Firestore status listener.

Why: Browser recording formats vary. The picker keeps the Slice 1 path usable without changing the shared contract or sending WebM under an MP4 filename.

Who: M2.
