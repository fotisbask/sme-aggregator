import os
from pathlib import Path

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parents[3]
load_dotenv(ROOT_DIR / ".env")

DATABASE_URL = os.environ.get("DATABASE_URL", "postgres://sme:sme_dev@127.0.0.1:5433/sme_aggregator")
REDIS_URL = os.environ.get("REDIS_URL", "redis://127.0.0.1:6380")
MOCK_SOURCES_URL = os.environ.get("MOCK_SOURCES_URL", "http://127.0.0.1:8095")
