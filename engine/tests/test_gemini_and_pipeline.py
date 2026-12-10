"""Unit tests for engine.gemini, engine.pipeline, and engine.agents."""
import json
from types import SimpleNamespace

from google.genai import errors, types
import pytest

from engine import config, gemini, pipeline
from engine.agents import build_pipeline_agent, run_pipeline
from engine.models import CaptureAnalysis, CaptureMedia, Defect, EngineError, NamedRef, OpenDefect, ProjectContext, RosterEntry


def _ctx(photo_uri: str | None = None) -> ProjectContext:
    return ProjectContext(
        project_id="demo",
        zone_id="Z-01",
        roster=[RosterEntry(id="W-01", name="Nimal", aliases=["Nimal aiya"])],
        zones=[NamedRef(id="Z-01", name="Block A")],
        equipment=[NamedRef(id="E-01", name="Mixer")],
        open_defects=[OpenDefect(id="D-001", description="Beam honeycombing", photo_uri=photo_uri)],
        vocabulary=["baas", "kanu"],
    )


def test_studio_media_upload_polls_until_active(tmp_path, monkeypatch):
    video = tmp_path / "clip.mp4"
    video.write_bytes(b"fake-mp4")

    monkeypatch.setattr(config, "GEMINI_BACKEND", "studio")
    monkeypatch.setattr(config, "FILE_UPLOAD_POLL_SECONDS", 0.0)

    polls = iter([
        SimpleNamespace(name="files/123", state=types.FileState.PROCESSING, uri=None),
        SimpleNamespace(name="files/123", state=types.FileState.ACTIVE, uri="https://generativelanguage.googleapis.com/v1/files/123"),
    ])

    fake_client = SimpleNamespace(
        files=SimpleNamespace(
            upload=lambda file, config: SimpleNamespace(name="files/123", state=types.FileState.PROCESSING, uri=None),
            get=lambda name: next(polls),
        )
    )
    monkeypatch.setattr(gemini, "client", lambda: fake_client)

    part = gemini.media_part(str(video), "video/mp4")
    assert part.file_data.file_uri.endswith("files/123")


def test_studio_media_upload_raises_invalid_media_on_failed(tmp_path, monkeypatch):
    video = tmp_path / "bad.mp4"
    video.write_bytes(b"bad")

    monkeypatch.setattr(config, "GEMINI_BACKEND", "studio")
    monkeypatch.setattr(config, "FILE_UPLOAD_POLL_SECONDS", 0.0)

    fake_client = SimpleNamespace(
        files=SimpleNamespace(
            upload=lambda file, config: SimpleNamespace(
                name="files/bad",
                state=types.FileState.FAILED,
                uri=None,
                error=SimpleNamespace(message="Unsupported codec"),
            ),
            get=lambda name: None,
        )
    )
    monkeypatch.setattr(gemini, "client", lambda: fake_client)

    with pytest.raises(EngineError) as exc:
        gemini.media_part(str(video), "video/mp4")
    assert exc.value.code == "invalid_media"


def test_generate_json_maps_quota_and_timeout_errors(monkeypatch):
    monkeypatch.setattr(gemini.time, "sleep", lambda _: None)

    def _raise_429(**kwargs):
        raise errors.APIError(429, {"error": {"message": "RESOURCE_EXHAUSTED"}})

    monkeypatch.setattr(gemini, "client", lambda: SimpleNamespace(models=SimpleNamespace(generate_content=_raise_429)))
    with pytest.raises(EngineError) as exc:
        gemini.generate_json("gemini-flash-latest", ["hi"], {}, "sys")
    assert exc.value.code == "quota"

    def _raise_timeout(**kwargs):
        raise TimeoutError("deadline exceeded")

    monkeypatch.setattr(gemini, "client", lambda: SimpleNamespace(models=SimpleNamespace(generate_content=_raise_timeout)))
    with pytest.raises(EngineError) as exc2:
        gemini.generate_json("gemini-flash-latest", ["hi"], {}, "sys")
    assert exc2.value.code == "timeout"


def test_site_analyst_attaches_before_photo_and_escalates_on_invalid_json(tmp_path, monkeypatch):
    before = tmp_path / "d001.jpg"
    before.write_bytes(b"jpg-bytes")
    video = tmp_path / "walk.mp4"
    video.write_bytes(b"mp4-bytes")

    monkeypatch.setattr(config, "GEMINI_BACKEND", "vertex")
    monkeypatch.setattr(config, "GEMINI_MODEL", "gemini-flash-latest")
    monkeypatch.setattr(config, "GEMINI_MODEL_HARD", "gemini-pro-latest")

    calls = []
    valid_payload = CaptureAnalysis(zone_id="Z-01").model_dump_json()

    def _fake_generate(model, parts, schema, system):
        calls.append((model, parts))
        if len(calls) == 1:
            return "{not-valid-json"
        return valid_payload

    monkeypatch.setattr(gemini, "generate_json", _fake_generate)
    out = pipeline.site_analyst(CaptureMedia(video_uri=str(video)), _ctx(photo_uri=str(before)))

    assert out.zone_id == "Z-01"
    assert [m for m, _ in calls] == ["gemini-flash-latest", "gemini-pro-latest"]
    # Verify before-photo text label was attached in parts
    assert any(isinstance(p, str) and "Reference BEFORE photo for open defect D-001" in p for p in calls[0][1])


def test_site_analyst_fallback_audio_and_photos(tmp_path, monkeypatch):
    audio = tmp_path / "note.m4a"
    audio.write_bytes(b"audio")
    photo = tmp_path / "p1.png"
    photo.write_bytes(b"png")

    monkeypatch.setattr(config, "GEMINI_BACKEND", "vertex")
    captured = []

    def _fake_generate(model, parts, schema, system):
        captured.extend(parts)
        return CaptureAnalysis(zone_id="Z-01").model_dump_json()

    monkeypatch.setattr(gemini, "generate_json", _fake_generate)
    out = pipeline.site_analyst(CaptureMedia(audio_uri=str(audio), photo_uris=[str(photo)]), _ctx())
    assert out.zone_id == "Z-01"
    assert any(isinstance(p, str) and "Walkthrough Photo 1:" in p for p in captured)


def test_analyze_falls_back_to_direct_on_adk_error_and_propagates_engine_error(monkeypatch):
    import engine.agents as agents_pkg

    monkeypatch.setattr(config, "USE_ADK", True)
    monkeypatch.setattr(pipeline, "site_analyst", lambda media, ctx, model=None: CaptureAnalysis(zone_id=ctx.zone_id))

    def _adk_framework_crash(media, ctx):
        raise RuntimeError("ADK runner failed")

    monkeypatch.setattr(agents_pkg, "run_pipeline", _adk_framework_crash)
    out = pipeline.analyze(CaptureMedia(video_uri="gs://b/v.mp4"), _ctx())
    assert out.zone_id == "Z-01"
    assert out.previous_defects[0].defect_id == "D-001"

    def _adk_engine_err(media, ctx):
        raise EngineError("invalid_media", "corrupt video")

    monkeypatch.setattr(agents_pkg, "run_pipeline", _adk_engine_err)
    with pytest.raises(EngineError) as exc:
        pipeline.analyze(CaptureMedia(video_uri="gs://b/v.mp4"), _ctx())
    assert exc.value.code == "invalid_media"


def test_build_adk_pipeline_agent_constructs_sequential_graph(monkeypatch):
    from google import genai

    monkeypatch.setattr(gemini, "client", lambda: genai.Client(api_key="test-key"))
    agent = build_pipeline_agent(CaptureMedia(video_uri="gs://b/v.mp4"), _ctx())
    assert agent.name == "baas_site_pipeline"
    assert [sa.name for sa in agent.sub_agents] == ["site_analyst", "verifier"]


def test_resolve_media_uri_handles_storage_object_paths(monkeypatch):
    monkeypatch.setattr(config, "GEMINI_BACKEND", "vertex")
    monkeypatch.setattr(config, "FIREBASE_STORAGE_BUCKET", "baas-demo.appspot.com")
    assert (
        pipeline._resolve_media_uri("projects/demo/captures/c1/frames/defect-00.jpg")
        == "gs://baas-demo.appspot.com/projects/demo/captures/c1/frames/defect-00.jpg"
    )
    assert pipeline._resolve_media_uri("gs://other/path.jpg") == "gs://other/path.jpg"


def test_adk_run_pipeline_executes_sequential_tools_end_to_end(monkeypatch):
    from google import genai

    def _make_mock_client():
        real_client = genai.Client(api_key="test-key")
        responses = iter([
            types.GenerateContentResponse(
                candidates=[
                    types.Candidate(
                        content=types.Content(
                            role="model",
                            parts=[types.Part.from_function_call(name="run_site_analysis", args={})],
                        )
                    )
                ]
            ),
            types.GenerateContentResponse(
                candidates=[
                    types.Candidate(
                        content=types.Content(
                            role="model",
                            parts=[types.Part.from_text(text="Site analysis complete.")],
                        )
                    )
                ]
            ),
            types.GenerateContentResponse(
                candidates=[
                    types.Candidate(
                        content=types.Content(
                            role="model",
                            parts=[types.Part.from_function_call(name="verify_current_analysis", args={})],
                        )
                    )
                ]
            ),
            types.GenerateContentResponse(
                candidates=[
                    types.Candidate(
                        content=types.Content(
                            role="model",
                            parts=[types.Part.from_text(text="Verification complete.")],
                        )
                    )
                ]
            ),
        ])

        async def _fake_generate_content_async(**kwargs):
            return next(responses)

        monkeypatch.setattr(real_client.aio.models, "generate_content", _fake_generate_content_async)
        return real_client

    monkeypatch.setattr(gemini, "new_client", _make_mock_client)

    raw_analysis = CaptureAnalysis(
        zone_id="Z-WRONG",
        defects=[
            Defect(
                description="Nimal left cement bags exposed",
                assigned_worker_id="W-01",
                timestamp="00:30",
                source="ai_observed",
                confidence="high",
            )
        ],
        unmatched_names=["Nimaliya"],
    )
    monkeypatch.setattr(pipeline, "site_analyst", lambda media, ctx, model=None: raw_analysis)

    for _ in range(2):
        out = run_pipeline(CaptureMedia(video_uri="gs://b/v.mp4"), _ctx())
        assert out.zone_id == "Z-01"
        assert out.defects[0].confidence == "medium"
        assert out.defects[0].assigned_worker_id is None
        assert "Nimal" not in out.defects[0].description
        assert out.previous_defects[0].defect_id == "D-001"
        assert any("did you mean: Nimal (W-01)" in u for u in out.unmatched_names)


def test_vertex_project_falls_back_to_adc_detection(monkeypatch):
    import google.auth

    monkeypatch.setattr(google.auth, "default", lambda: (None, "detected-cloud-run-proj"))
    assert gemini._resolve_vertex_project("") == "detected-cloud-run-proj"
    assert gemini._resolve_vertex_project("explicit-proj") == "explicit-proj"


def test_strip_json_fences_and_video_mime_inference(tmp_path, monkeypatch):
    mov = tmp_path / "walk.mov"
    mov.write_bytes(b"mov-bytes")
    monkeypatch.setattr(config, "GEMINI_BACKEND", "vertex")

    fenced = f"```json\n{CaptureAnalysis(zone_id='Z-01').model_dump_json()}\n```"
    seen_mimes = []

    def _fake_generate(model, parts, schema, system):
        for p in parts:
            if hasattr(p, "inline_data") and p.inline_data is not None:
                seen_mimes.append(p.inline_data.mime_type)
        return fenced

    monkeypatch.setattr(gemini, "generate_json", _fake_generate)
    out = pipeline.site_analyst(CaptureMedia(video_uri=str(mov)), _ctx())
    assert out.zone_id == "Z-01"
    assert seen_mimes == ["video/quicktime"]


def test_vertex_large_local_file_without_bucket_raises_invalid_media(tmp_path, monkeypatch):
    big = tmp_path / "big.mp4"
    big.write_bytes(b"x")
    monkeypatch.setattr(config, "GEMINI_BACKEND", "vertex")
    monkeypatch.setattr(config, "FIREBASE_STORAGE_BUCKET", "")
    monkeypatch.setattr(gemini, "_INLINE_BYTE_LIMIT", 0)

    with pytest.raises(EngineError) as exc:
        gemini.media_part(str(big), "video/mp4")
    assert exc.value.code == "invalid_media"


def test_http_media_part_fetches_remote_before_photo(monkeypatch):
    class _FakeResp:
        headers = type("H", (), {"get_content_type": lambda self: "image/jpeg"})()

        def read(self, limit=-1):
            return b"jpeg-bytes"

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    monkeypatch.setattr(gemini, "urlopen", lambda req, timeout=10: _FakeResp())
    part = gemini.media_part("https://example.com/before.jpg", "image/png")
    assert part.inline_data.data == b"jpeg-bytes"
    assert part.inline_data.mime_type == "image/jpeg"


def test_site_analyst_switches_model_when_primary_is_busy(monkeypatch, tmp_path):
    from engine.models import EngineError

    video = tmp_path / "walk.mp4"
    video.write_bytes(b"\x00" * 128)
    monkeypatch.setattr(config, "GEMINI_BACKEND", "vertex")
    monkeypatch.setattr(config, "GEMINI_MODEL", "busy-model")
    monkeypatch.setattr(config, "GEMINI_MODEL_HARD", "backup-model")
    calls = []

    def _fake_generate(model, parts, schema, system):
        calls.append(model)
        if model == "busy-model":
            raise EngineError("timeout", "Transient Gemini backend error (503): high demand")
        return CaptureAnalysis(zone_id="Z-01").model_dump_json()

    monkeypatch.setattr(gemini, "generate_json", _fake_generate)
    assert pipeline.site_analyst(CaptureMedia(video_uri=str(video)), _ctx()).zone_id == "Z-01"
    assert calls == ["busy-model", "backup-model"]


def test_site_analyst_does_not_switch_model_for_other_errors(monkeypatch, tmp_path):
    from engine.models import EngineError

    video = tmp_path / "walk.mp4"
    video.write_bytes(b"\x00" * 128)
    monkeypatch.setattr(config, "GEMINI_BACKEND", "vertex")
    monkeypatch.setattr(config, "GEMINI_MODEL", "main-model")
    monkeypatch.setattr(config, "GEMINI_MODEL_HARD", "backup-model")
    calls = []

    def _fake_generate(model, parts, schema, system):
        calls.append(model)
        raise EngineError("quota", "429")

    monkeypatch.setattr(gemini, "generate_json", _fake_generate)
    with pytest.raises(EngineError):
        pipeline.site_analyst(CaptureMedia(video_uri=str(video)), _ctx())
    assert calls == ["main-model"]


# ---------- Network resilience (WinError 10054, stalled uploads, big phone videos) ----------
def test_connection_reset_is_retried_then_reported_as_network_error():
    import httpx

    calls = []

    def _reset():
        calls.append(1)
        raise ConnectionResetError(10054, "An existing connection was forcibly closed by the remote host")

    with pytest.raises(gemini.EngineError) as err:
        gemini._with_retries(_reset, max_attempts=2)
    assert len(calls) == 2
    assert err.value.code == "timeout" and "Network error" in err.value.message
    assert gemini._is_retryable(httpx.ReadTimeout("read timed out"))


def test_clients_have_a_request_time_limit(monkeypatch):
    monkeypatch.setattr(config, "GEMINI_TIMEOUT_SECONDS", 42)
    assert gemini._http_options().timeout == 42_000


def _clip(path, size="1280x720"):
    import shutil
    import subprocess

    if shutil.which("ffmpeg") is None:
        pytest.skip("ffmpeg needed")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"testsrc=size={size}:rate=30",
                    "-f", "lavfi", "-i", "sine=frequency=300", "-t", "3", "-pix_fmt", "yuv420p", "-c:v", "libx264",
                    "-c:a", "aac", "-shortest", str(path)], check=True)
    return path


def _dims(path):
    import json
    import subprocess

    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "json", str(path)], capture_output=True, text=True, check=True).stdout
    s = json.loads(out)["streams"][0]
    return s["width"], s["height"]


def test_small_videos_are_sent_as_they_are(monkeypatch, tmp_path):
    src = _clip(tmp_path / "walk.mp4")
    monkeypatch.setattr(config, "STUDIO_SHRINK_ABOVE_MB", 20)
    assert gemini._shrink_video(src, tmp_path / "small.mp4") == src


@pytest.mark.parametrize("size, expected", [("1280x720", (852, 480)), ("720x1280", (480, 852))])
def test_big_videos_get_a_480p_copy_keeping_shape(monkeypatch, tmp_path, size, expected):
    src = _clip(tmp_path / "walk.mp4", size)
    monkeypatch.setattr(config, "STUDIO_SHRINK_ABOVE_MB", 0)
    out = gemini._shrink_video(src, tmp_path / "small.mp4")
    assert out != src and _dims(out) == expected
