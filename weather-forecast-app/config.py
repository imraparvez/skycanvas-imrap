"""config.py - all settings live here.

Values are read from the .env file (via python-dotenv) so that secrets such as
the API key are never written inside the source code.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

# Load variables from the .env file that sits next to this file.
load_dotenv(Path(__file__).resolve().parent / ".env")


def _to_int(name, default):
    """Read an integer environment variable, falling back safely."""
    try:
        return int(os.getenv(name, default))
    except (TypeError, ValueError):
        return default


class Config:
    # The placeholder text from .env.example is treated as "no key".
    _raw_key = os.getenv("OPENWEATHER_API_KEY", "").strip()
    API_KEY = "" if _raw_key in ("", "your_api_key_here") else _raw_key

    BASE_URL = "https://api.openweathermap.org"
    REQUEST_TIMEOUT = _to_int("REQUEST_TIMEOUT", 8)      # seconds
    CACHE_SECONDS = _to_int("CACHE_SECONDS", 300)        # 5 minutes
    DEFAULT_CITY = os.getenv("DEFAULT_CITY", "Bengaluru").strip() or "Bengaluru"
    DEBUG = os.getenv("FLASK_DEBUG", "0") == "1"
