"""Thin wrapper over the Google Gen AI SDK. Only the engine imports this."""
from functools import lru_cache

from google import genai
from google.genai import types

from . import config
from .models import EngineError


@lru_cache(maxsize=1)
def client() -> genai.Client:
    if config.GEMINI_BACKEND == "vertex":
        return genai.Client(vertexai=True, project=config.GOOGLE_CLOUD_PROJECT, location=config.GOOGLE_CLOUD_LOCATION)
    if not config.GEMINI_API_KEY:
        raise EngineError("quota", "GEMINI_API_KEY is empty for GEMINI_BACKEND=studio")
    return genai.Client(api_key=config.GEMINI_API_KEY)


def media_part(uri: str, mime_type: str) -> types.Part:
    """Vertex reads gs:// directly. AI Studio needs a Files API upload (files expire after a while)."""
    if config.GEMINI_BACKEND == "vertex" and uri.startswith("gs://"):
        return types.Part.from_uri(file_uri=uri, mime_type=mime_type)
    if uri.startswith("gs://"):
        raise EngineError("invalid_media", "AI Studio backend needs a local file path; download from Storage first")
    uploaded = client().files.upload(file=uri)
    # TODO(M1): poll uploaded.state until ACTIVE for large videos before using it.
    return types.Part.from_uri(file_uri=uploaded.uri, mime_type=mime_type)


def generate_json(model: str, parts: list, json_schema: dict, system: str) -> str:
    """One structured-output call. Returns raw JSON text; caller validates."""
    cfg = types.GenerateContentConfig(
        system_instruction=system,
        response_mime_type="application/json",
        response_json_schema=json_schema,   # verify the field name for your SDK version (response_schema on older ones)
        temperature=0.2,
    )
    resp = client().models.generate_content(model=model, contents=parts, config=cfg)
    return resp.text


def generate_text(model: str, prompt: str, system: str) -> str:
    cfg = types.GenerateContentConfig(system_instruction=system, temperature=0.4)
    return client().models.generate_content(model=model, contents=[prompt], config=cfg).text
