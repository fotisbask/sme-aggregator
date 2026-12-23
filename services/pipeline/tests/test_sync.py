from datetime import datetime, timezone

import psycopg
import pytest

from pipeline.config import DATABASE_URL
from pipeline.connectors.base import Connector
from pipeline.models import Profile
from pipeline.sync import run_sync

SOURCE_KEY = "test-fake"


class FakeConnector(Connector):
    key = SOURCE_KEY
    name = "Fake Platform"
    url = "https://fake.example"

    def __init__(self, records):
        self.records = records
        self.requested_since = None

    def extract(self, since):
        self.requested_since = since
        return iter(self.records)

    def transform(self, raw):
        return Profile(
            external_id=raw["id"],
            type="freelancer",
            name=raw["name"],
            profile_url=f"https://fake.example/{raw['id']}",
            skills_offered=raw.get("skills", []),
            source_updated_at=raw["updated"],
        )


def day(n):
    return datetime(2026, 12, n, tzinfo=timezone.utc)


def remove_test_source(conn):
    conn.execute("DELETE FROM profiles WHERE source_id IN (SELECT id FROM sources WHERE key = %s)", (SOURCE_KEY,))
    conn.execute("DELETE FROM sync_runs WHERE source_id IN (SELECT id FROM sources WHERE key = %s)", (SOURCE_KEY,))
    conn.execute("DELETE FROM sources WHERE key = %s", (SOURCE_KEY,))


@pytest.fixture
def conn():
    try:
        connection = psycopg.connect(DATABASE_URL, autocommit=True, connect_timeout=3)
    except psycopg.OperationalError:
        pytest.skip("database is not running")
    remove_test_source(connection)
    yield connection
    remove_test_source(connection)
    connection.close()


def records():
    return [
        {"id": "1", "name": "Maria P.", "skills": ["seo"], "updated": day(1)},
        {"id": "2", "name": "Nikos K.", "skills": ["accounting"], "updated": day(2)},
    ]


def profile_rows(conn):
    return conn.execute(
        """
        SELECT external_id, name, is_active FROM profiles
        WHERE source_id = (SELECT id FROM sources WHERE key = %s)
        ORDER BY external_id
        """,
        (SOURCE_KEY,),
    ).fetchall()


def test_second_full_sync_changes_nothing(conn):
    first = run_sync(conn, FakeConnector(records()), "full")
    second = run_sync(conn, FakeConnector(records()), "full")
    assert first["inserted"] == 2
    assert second["inserted"] == 0 and second["unchanged"] == 2
    assert len(profile_rows(conn)) == 2


def test_changed_profile_is_updated(conn):
    run_sync(conn, FakeConnector(records()), "full")
    changed = records()
    changed[0]["name"] = "Maria Papadopoulou"
    stats = run_sync(conn, FakeConnector(changed), "full")
    assert stats["updated"] == 1 and stats["unchanged"] == 1
    assert profile_rows(conn)[0][1] == "Maria Papadopoulou"


def test_full_sync_deactivates_missing_and_reactivates(conn):
    run_sync(conn, FakeConnector(records()), "full")
    stats = run_sync(conn, FakeConnector(records()[:1]), "full")
    assert stats["deactivated"] == 1
    assert profile_rows(conn)[1][2] is False

    stats = run_sync(conn, FakeConnector(records()), "full")
    assert stats["updated"] == 1
    assert profile_rows(conn)[1][2] is True


def test_incremental_sync_never_deactivates(conn):
    run_sync(conn, FakeConnector(records()), "full")
    stats = run_sync(conn, FakeConnector([]), "incremental")
    assert stats["deactivated"] == 0
    assert all(active for _, _, active in profile_rows(conn))


def test_empty_full_sync_does_not_wipe_source(conn):
    run_sync(conn, FakeConnector(records()), "full")
    stats = run_sync(conn, FakeConnector([]), "full")
    assert stats["deactivated"] == 0


def test_incremental_sync_starts_from_last_watermark(conn):
    run_sync(conn, FakeConnector(records()), "full")
    connector = FakeConnector([])
    run_sync(conn, connector, "incremental")
    assert connector.requested_since == day(2)


def test_invalid_and_duplicate_records(conn):
    batch = records() + [
        {"id": "", "name": "No id", "updated": day(3)},
        {"id": "1", "name": "Maria P.", "skills": ["seo"], "updated": day(1)},
    ]
    stats = run_sync(conn, FakeConnector(batch), "full")
    assert stats["inserted"] == 2 and stats["rejected"] == 1


def test_failed_sync_rolls_back_and_is_recorded(conn):
    class BrokenConnector(FakeConnector):
        def extract(self, since):
            yield records()[0]
            raise RuntimeError("platform went down")

    with pytest.raises(RuntimeError):
        run_sync(conn, BrokenConnector([]), "full")
    assert profile_rows(conn) == []
    status, error = conn.execute(
        "SELECT status, error FROM sync_runs WHERE source_id = (SELECT id FROM sources WHERE key = %s)",
        (SOURCE_KEY,),
    ).fetchone()
    assert status == "failed" and "went down" in error
