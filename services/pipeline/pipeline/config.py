import os
from pathlib import Path

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parents[3]
load_dotenv(ROOT_DIR / ".env")

DATABASE_URL = os.environ.get("DATABASE_URL", "postgres://sme:sme_dev@127.0.0.1:5433/sme_aggregator")
MOCK_SOURCES_URL = os.environ.get("MOCK_SOURCES_URL", "http://127.0.0.1:8095")
