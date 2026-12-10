# S1 AI engine status
Owner: M1 · Last updated: 2026-12-09 16:52

## Done
- Hardened `schema_builder.py`, `gemini.py`, `site_analyst.md`, and `pipeline.py` (Singlish glossary, before/after defect memory with `gs://` + Storage-path + HTTPS image support, Cloud Run ADC project detection & `GEMINI_LOCATION`, >15 MB Vertex staging guard, duration timestamp clamping, `GEMINI_MODEL_HARD` retry).
- Added `engine/verifier.py` (0 invented IDs, RapidFuzz `"did you mean"` hints, `ai_observed` medium cap & worker-name scrubbing, `ai_observed` vs `supervisor_said` deduplication, open-defect backfill).
- Added `engine/merger.py` (zone-aware cross-supervisor `merge_day()` preserving distinct floor work while merging shared defects/attendance/equipment).
- Added ADK `SequentialAgent` orchestration in `engine/agents/` (`site_analyst`, `verifier`, `orchestrator`) with loop-scoped async client cleanup and direct-pipeline fallback.
- Upgraded `engine/eval/run_eval.py` (6 metrics, `--init-key`, `--validate-keys`), added `engine/eval/smoke.py`, and verified end-to-end ADK `Runner` + unit tests (31/31 `MOCK_AI=true`, 27/27 `MOCK_AI=false`).

- Real `MOCK_AI=false` run on AI Studio (2026-12-10, by M2): the Z-01 test clip matched the answer key (attendance, defects incl. D-002 fixed, cement low, mixer, tasks). Default models moved to `gemini-3.6-flash` / `gemini-3.8-flash` (new keys have no `-latest` or 2.5 models); a busy (503) or timed-out main model now falls back to the backup model.

- Network resilience (2026-12-10, by M2): every Gemini request has a time limit (`GEMINI_TIMEOUT_SECONDS`, 180 s); dropped or reset connections (WinError 10054) are retried and reported as `timeout`, so the backup model is tried; videos over `STUDIO_SHRINK_ABOVE_MB` (20) get a 480p copy for AI Studio (45 MB -> 2.3 MB). Real run, direct pipeline: 83 s.

## In progress
- Live `MOCK_AI=false` Gemini smoke test and accuracy evaluation over narrated clips.

## Next
- Copy `.env.example` to `.env`, run `MOCK_AI=false .venv/bin/python -m engine.eval.smoke`, add narrated `.mp4` clips + `--init-key` answer keys, run `--validate-keys` then `engine.eval.run_eval`.

## Blocked on
- `.env` Gemini credentials and test clips + answer keys in `engine/eval/videos/` and `engine/eval/answer_keys/`.

## Contract changes requested
- None (`"did you mean"` suggestions stay inside `unmatched_names` strings so C2 remains `v1.0.0`).
