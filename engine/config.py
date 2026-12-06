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
GEMINI_BACKEND = os.getenv("GEMINI_BACKEND", "vertex")  # vertex | studio
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-latest")
GEMINI_MODEL_HARD = os.getenv("GEMINI_MODEL_HARD", "gemini-pro-latest")
GOOGLE_CLOUD_PROJECT = os.getenv("GOOGLE_CLOUD_PROJECT", "")
GOOGLE_CLOUD_LOCATION = os.getenv("GOOGLE_CLOUD_LOCATION", "asia-south1")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
