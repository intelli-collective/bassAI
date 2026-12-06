# C1 AI engine interface (owner M1; `write_report`, `worker_message`, `alert_text` owned by M4 in `engine/reporter/`)

Python package `engine`. Callers import only these functions.

```python
from engine import analyze, merge_day, write_report, worker_message, alert_text

analyze(media: CaptureMedia, ctx: ProjectContext) -> CaptureAnalysis
merge_day(analyses: list[CaptureAnalysis]) -> CaptureAnalysis          # duplicates across supervisors merged
write_report(records: DayRecords, audience: "engineer" | "owner", language: "en" | "si") -> str   # markdown
worker_message(worker: Worker, tasks: list[str], pay: PayRow | None, language: "si" | "en") -> str
alert_text(alert: Alert, language: "en" | "si") -> str
```

- `CaptureMedia`: `video_uri` (gs:// or local path), or fallback mode `audio_uri` + `photo_uris`.
- `ProjectContext`: roster (id, name, aliases), zones (id, name), equipment (id, name), open defects for the zone (id, description, photo_uri), site vocabulary.
- `CaptureAnalysis`: the C2 schema.
- With `MOCK_AI=true` every function returns fixtures from `contracts/fixtures/` and never calls Gemini.
- Errors: raise `engine.EngineError(code, message)`; codes `timeout`, `quota`, `invalid_media`, `schema_violation`.

Models live in `engine/models.py`.
