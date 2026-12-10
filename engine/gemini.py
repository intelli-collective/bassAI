"""Thin wrapper over the Google Gen AI SDK. Only the engine imports this."""
from functools import lru_cache
import logging
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from typing import Callable, TypeVar
from urllib.request import Request, urlopen

import httpx
from google import genai
from google.genai import errors, types

from . import config
from .models import EngineError

T = TypeVar("T")
logger = logging.getLogger(__name__)

# Dropped or reset connections (WinError 10054), DNS blips and read timeouts: worth one more try.
_NETWORK_ERRORS = (ConnectionError, httpx.TransportError)

_TRANSIENT_CODES = {408, 429, 500, 502, 503, 504}
_INLINE_BYTE_LIMIT = 15 * 1024 * 1024


def _resolve_vertex_project(configured: str) -> str:
    if configured:
        return configured
    try:
        import google.auth

        _, detected = google.auth.default()
        if detected:
            return str(detected)
    except Exception:
        pass
    raise EngineError("quota", "GOOGLE_CLOUD_PROJECT is empty for GEMINI_BACKEND=vertex")


def _build_client(backend: str, project: str, location: str, api_key: str) -> genai.Client:
    if backend == "vertex":
        resolved_project = _resolve_vertex_project(project)
        return genai.Client(vertexai=True, project=resolved_project, location=location, http_options=_http_options())
    if not api_key:
        raise EngineError("quota", "GEMINI_API_KEY is empty for GEMINI_BACKEND=studio")
    return genai.Client(api_key=api_key, http_options=_http_options())


def _http_options() -> types.HttpOptions:
    """A time limit on every request, so a stalled connection fails fast instead of hanging for minutes."""
    return types.HttpOptions(timeout=int(config.GEMINI_TIMEOUT_SECONDS * 1000))


@lru_cache(maxsize=4)
def _client_for(backend: str, project: str, location: str, api_key: str) -> genai.Client:
    return _build_client(backend, project, location, api_key)


def client() -> genai.Client:
    return _client_for(
        config.GEMINI_BACKEND,
        config.GOOGLE_CLOUD_PROJECT,
        config.GEMINI_LOCATION,
        config.GEMINI_API_KEY,
    )


def new_client() -> genai.Client:
    """Return an uncached client for loop-scoped async ADK runs."""
    return _build_client(
        config.GEMINI_BACKEND,
        config.GOOGLE_CLOUD_PROJECT,
        config.GEMINI_LOCATION,
        config.GEMINI_API_KEY,
    )


def _map_exception(exc: Exception) -> EngineError:
    if isinstance(exc, EngineError):
        return exc
    if isinstance(exc, TimeoutError):
        return EngineError("timeout", str(exc) or "Gemini request timed out")
    if isinstance(exc, _NETWORK_ERRORS):
        return EngineError("timeout", f"Network error talking to Gemini: {str(exc)[:400] or exc.__class__.__name__}")

    msg = str(exc) or exc.__class__.__name__
    lower = msg.lower()

    if isinstance(exc, errors.APIError):
        code = getattr(exc, "code", None)
        if code == 429 or "resource_exhausted" in lower or "quota" in lower:
            return EngineError("quota", msg[:500])
        if code in (408, 504) or "deadline_exceeded" in lower or "timeout" in lower:
            return EngineError("timeout", msg[:500])
        if code == 400 and any(k in lower for k in ("mime", "file", "video", "audio", "media", "uri", "image")):
            return EngineError("invalid_media", msg[:500])
        if code in (401, 403):
            return EngineError("quota", msg[:500])
        if code in (500, 502, 503):
            return EngineError("timeout", f"Transient Gemini backend error ({code}): {msg[:400]}")
        return EngineError("schema_violation", msg[:500])

    if "timeout" in lower or "timed out" in lower or "deadline" in lower:
        return EngineError("timeout", msg[:500])
    if "quota" in lower or "resource_exhausted" in lower:
        return EngineError("quota", msg[:500])
    return EngineError("invalid_media", msg[:500])


def _is_retryable(exc: Exception) -> bool:
    if isinstance(exc, (TimeoutError, *_NETWORK_ERRORS)):
        return True
    if isinstance(exc, errors.APIError):
        return getattr(exc, "code", None) in _TRANSIENT_CODES
    return False


def _with_retries(fn: Callable[[], T], max_attempts: int = 2) -> T:
    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            return fn()
        except Exception as exc:
            last_exc = exc
            if attempt < max_attempts and _is_retryable(exc):
                time.sleep(min(2.0 * attempt, 5.0))
                continue
            raise _map_exception(exc) from exc
    assert last_exc is not None
    raise _map_exception(last_exc)


def _wait_for_active(file_obj: types.File) -> types.File:
    """Poll Studio Files API until an uploaded video/audio file reaches ACTIVE."""
    deadline = time.monotonic() + config.FILE_UPLOAD_TIMEOUT_SECONDS
    current = file_obj
    while True:
        state_val = getattr(current.state, "value", current.state)
        if state_val == types.FileState.ACTIVE.value or current.state == types.FileState.ACTIVE:
            return current
        if state_val == types.FileState.FAILED.value or current.state == types.FileState.FAILED:
            err_msg = getattr(getattr(current, "error", None), "message", None) or "Uploaded media processing failed"
            raise EngineError("invalid_media", str(err_msg))
        if time.monotonic() >= deadline:
            raise EngineError("timeout", f"Timed out waiting for uploaded media {current.name} to become ACTIVE")
        time.sleep(config.FILE_UPLOAD_POLL_SECONDS)
        if not current.name:
            raise EngineError("invalid_media", "Uploaded file is missing a Files API name")
        current = client().files.get(name=current.name)


def _upload_studio_file(path: Path, mime_type: str) -> types.Part:
    def _upload_and_wait() -> types.Part:
        uploaded = client().files.upload(file=str(path), config=types.UploadFileConfig(mime_type=mime_type))
        active = _wait_for_active(uploaded)
        if not active.uri:
            raise EngineError("invalid_media", f"Uploaded file {active.name} returned no URI")
        return types.Part.from_uri(file_uri=active.uri, mime_type=mime_type)

    return _with_retries(_upload_and_wait, max_attempts=2)


def _download_gcs_to_studio(gs_uri: str, mime_type: str) -> types.Part:
    """Download a gs:// object to a temporary file and upload to AI Studio Files API."""
    without_scheme = gs_uri[5:]
    if "/" not in without_scheme:
        raise EngineError("invalid_media", f"Malformed GCS URI: {gs_uri}")
    bucket_name, blob_name = without_scheme.split("/", 1)
    try:
        from google.cloud import storage

        gcs = storage.Client(project=config.GOOGLE_CLOUD_PROJECT or None)
        blob = gcs.bucket(bucket_name).blob(blob_name)
        suffix = Path(blob_name).suffix or ".bin"
        with tempfile.TemporaryDirectory() as tmp:
            local = Path(tmp) / f"media{suffix}"
            blob.download_to_filename(str(local))
            if mime_type.startswith("video/"):
                local = _shrink_video(local, Path(tmp) / "small.mp4")
            return _upload_studio_file(local, mime_type)
    except EngineError:
        raise
    except Exception as exc:
        raise EngineError("invalid_media", f"Failed to fetch {gs_uri} for Studio backend: {exc}") from exc


def _shrink_video(src: Path, dst: Path) -> Path:
    """Phone videos run 100-250 MB. Gemini samples about 1 frame a second at low resolution, so a 480p copy
    with mono speech keeps every finding and uploads in seconds. Evidence frames are cut from the original."""
    if src.stat().st_size <= config.STUDIO_SHRINK_ABOVE_MB * 1024 * 1024 or shutil.which("ffmpeg") is None:
        return src
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-vf", "scale=480:480:force_original_aspect_ratio=increase,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-r", "15",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-c:a", "aac", "-ac", "1", "-b:a", "64k",
           "-movflags", "+faststart", str(dst)]
    try:
        subprocess.run(cmd, check=True, timeout=300)
    except (subprocess.SubprocessError, OSError) as exc:
        logger.warning("Could not shrink %s (%s); uploading the original", src.name, exc)
        return src
    logger.info("Shrunk video for Gemini: %.1f MB -> %.1f MB", src.stat().st_size / 1048576, dst.stat().st_size / 1048576)
    return dst


def _fetch_http_bytes(url: str, mime_type: str) -> types.Part:
    """Download an HTTP/HTTPS reference image into inline Part bytes (capped at 15 MB)."""
    try:
        req = Request(url, headers={"User-Agent": "baas-ai-engine/1.0"})
        with urlopen(req, timeout=10) as resp:
            data = resp.read(_INLINE_BYTE_LIMIT + 1)
            header_mime = resp.headers.get_content_type() if resp.headers else None
        if len(data) > _INLINE_BYTE_LIMIT:
            raise EngineError("invalid_media", f"Remote media {url} exceeds {_INLINE_BYTE_LIMIT} bytes")
        resolved_mime = header_mime if header_mime and header_mime != "application/octet-stream" else mime_type
        return types.Part.from_bytes(data=data, mime_type=resolved_mime)
    except EngineError:
        raise
    except Exception as exc:
        raise EngineError("invalid_media", f"Failed to fetch remote media {url}: {exc}") from exc


def media_part(uri: str, mime_type: str) -> types.Part:
    """Build a Gemini Part from gs://, https://, or a local path across Vertex and AI Studio."""
    if uri.startswith(("http://", "https://")):
        return _fetch_http_bytes(uri, mime_type)

    if uri.startswith("gs://"):
        if config.GEMINI_BACKEND == "vertex":
            return types.Part.from_uri(file_uri=uri, mime_type=mime_type)
        return _download_gcs_to_studio(uri, mime_type)

    path = Path(uri)
    if not path.is_file():
        raise EngineError("invalid_media", f"Media file not found: {uri}")

    size = path.stat().st_size

    # Vertex AI has no Files API; inline bytes work up to ~15 MB, larger clips stage to GCS.
    if config.GEMINI_BACKEND == "vertex":
        if size <= _INLINE_BYTE_LIMIT:
            return types.Part.from_bytes(data=path.read_bytes(), mime_type=mime_type)
        if config.FIREBASE_STORAGE_BUCKET:
            try:
                from google.cloud import storage

                gcs = storage.Client(project=config.GOOGLE_CLOUD_PROJECT or None)
                blob_path = f"eval_tmp/{path.name}"
                gcs.bucket(config.FIREBASE_STORAGE_BUCKET).blob(blob_path).upload_from_filename(
                    str(path), content_type=mime_type
                )
                return types.Part.from_uri(
                    file_uri=f"gs://{config.FIREBASE_STORAGE_BUCKET}/{blob_path}",
                    mime_type=mime_type,
                )
            except Exception as exc:
                raise EngineError("invalid_media", f"Failed staging large local file to GCS: {exc}") from exc
        raise EngineError(
            "invalid_media",
            f"Local file {path.name} ({size // (1024 * 1024)} MB) exceeds Vertex inline limit; "
            "set FIREBASE_STORAGE_BUCKET or use GEMINI_BACKEND=studio",
        )

    # AI Studio: inline small images directly, upload audio/video via Files API and wait until ACTIVE.
    if mime_type.startswith("image/") and size <= _INLINE_BYTE_LIMIT:
        return types.Part.from_bytes(data=path.read_bytes(), mime_type=mime_type)

    return _upload_studio_file(path, mime_type)


def strip_json_fences(raw: str) -> str:
    """Strip optional markdown code fences around JSON responses."""
    s = raw.strip()
    if s.startswith("```"):
        lines = s.splitlines()
        if len(lines) >= 2 and lines[-1].strip().startswith("```"):
            s = "\n".join(lines[1:-1]).strip()
    return s


def generate_json(
    model: str,
    parts: list,
    json_schema: dict,
    system: str,
    temperature: float = 0.2,
) -> str:
    """One structured-output call. Returns raw JSON text; caller validates."""
    cfg = types.GenerateContentConfig(
        system_instruction=system,
        response_mime_type="application/json",
        response_json_schema=json_schema,
        temperature=temperature,
    )

    def _call() -> str:
        resp = client().models.generate_content(model=model, contents=parts, config=cfg)
        text = getattr(resp, "text", None)
        if not text or not text.strip():
            raise EngineError("schema_violation", "Gemini returned an empty JSON response")
        return text

    return _with_retries(_call, max_attempts=2)


def generate_text(model: str, prompt: str, system: str, temperature: float = 0.4) -> str:
    """One plain-text generation call."""
    cfg = types.GenerateContentConfig(system_instruction=system, temperature=temperature)

    def _call() -> str:
        resp = client().models.generate_content(model=model, contents=[prompt], config=cfg)
        text = getattr(resp, "text", None)
        if not text or not text.strip():
            raise EngineError("schema_violation", "Gemini returned an empty text response")
        return text

    return _with_retries(_call, max_attempts=2)
