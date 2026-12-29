import os

from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.environ.get("DATABASE_URL", "postgres://sme:sme_dev@127.0.0.1:5433/sme_aggregator")
REDIS_URL = os.environ.get("REDIS_URL", "redis://127.0.0.1:6380")
REDIS_PASSWORD = os.environ.get("REDIS_PASSWORD")
MOCK_SOURCES_URL = os.environ.get("MOCK_SOURCES_URL", "http://127.0.0.1:8095")
POSTGRES_JAR = os.environ.get("POSTGRES_JAR", "/usr/share/java/postgresql.jar")
SPARK_MEMORY = os.environ.get("SPARK_MEMORY", "2g")
