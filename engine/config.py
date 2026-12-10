"""Engine settings, read from the environment."""
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

ROOT = Path(__file__).resolve().parent.parent
CONTRACTS = ROOT / "contracts"
FIXTURES = CONTRACTS / "fixtures"
SCHEMA_PATH = CONTRACTS / "analysis.schema.json"

MOCK_AI = os.getenv("MOCK_AI", "true").lower() == "true"
USE_ADK = os.getenv("USE_ADK", "true").lower() == "true"
GEMINI_BACKEND = os.getenv("GEMINI_BACKEND", "vertex")  # vertex | studio
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.6-flash")
GEMINI_MODEL_HARD = os.getenv("GEMINI_MODEL_HARD", "gemini-3.8-flash")
GOOGLE_CLOUD_PROJECT = (
    os.getenv("GOOGLE_CLOUD_PROJECT")
    or os.getenv("GCLOUD_PROJECT")
    or os.getenv("GCP_PROJECT")
    or ""
)
GOOGLE_CLOUD_LOCATION = os.getenv("GOOGLE_CLOUD_LOCATION", "asia-south1")
GEMINI_LOCATION = os.getenv("GEMINI_LOCATION") or GOOGLE_CLOUD_LOCATION
FIREBASE_STORAGE_BUCKET = os.getenv("FIREBASE_STORAGE_BUCKET", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")

GEMINI_TIMEOUT_SECONDS = float(os.getenv("GEMINI_TIMEOUT_SECONDS", "180"))  # per HTTP request to Gemini
STUDIO_SHRINK_ABOVE_MB = float(os.getenv("STUDIO_SHRINK_ABOVE_MB", "20"))  # smaller copy of big videos for AI Studio
FILE_UPLOAD_POLL_SECONDS = float(os.getenv("FILE_UPLOAD_POLL_SECONDS", "2.0"))
FILE_UPLOAD_TIMEOUT_SECONDS = float(os.getenv("FILE_UPLOAD_TIMEOUT_SECONDS", "120"))
DROP_LOW_CONFIDENCE_AI_OBSERVED = os.getenv("DROP_LOW_CONFIDENCE_AI_OBSERVED", "false").lower() == "true"
SENTINEL_NONE = "NONE"
