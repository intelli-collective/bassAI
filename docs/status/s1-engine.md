# S1 AI engine status
Owner: M1 · Last updated: 2026-12-08 08:02

## Done
- Hardened `schema_builder.py`, `gemini.py`, `site_analyst.md`, and `pipeline.py` (Singlish glossary, before/after defect memory, Cloud Run ADC project auto-detection & `GEMINI_LOCATION`, GCS/Studio media fallback, >15 MB Vertex staging guard, duration timestamp clamping, `GEMINI_MODEL_HARD` retry).
- Added `engine/verifier.py` (0 invented IDs, RapidFuzz `"did you mean"` hints, `ai_observed` medium cap & worker-name scrubbing, `ai_observed` vs `supervisor_said` deduplication, open-defect backfill).
- Added `engine/merger.py` (deterministic + RapidFuzz + Gemini semantic cross-supervisor `merge_day()`).
- Added ADK `SequentialAgent` orchestration in `engine/agents/` (`site_analyst`, `verifier`, `orchestrator`) with loop-scoped async client cleanup and direct-pipeline fallback.
- Upgraded `engine/eval/run_eval.py` (6 metrics, `--init-key`, `--validate-keys`), added `engine/eval/smoke.py`, and verified end-to-end ADK `Runner` + unit tests (29/29 `MOCK_AI=true`, 25/25 `MOCK_AI=false`).

## In progress
- Live `MOCK_AI=false` Gemini smoke test and accuracy evaluation over narrated clips.

## Next
- Copy `.env.example` to `.env`, run `MOCK_AI=false .venv/bin/python -m engine.eval.smoke`, add narrated `.mp4` clips + `--init-key` answer keys, run `--validate-keys` then `engine.eval.run_eval`.

## Blocked on
- `.env` Gemini credentials and test clips + answer keys in `engine/eval/videos/` and `engine/eval/answer_keys/`.

## Contract changes requested
- None (`"did you mean"` suggestions stay inside `unmatched_names` strings so C2 remains `v1.0.0`).
