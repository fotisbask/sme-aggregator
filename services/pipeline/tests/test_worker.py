import asyncio
from types import SimpleNamespace

import pytest

from pipeline import worker


def run_job(source="smehub", mode="full"):
    job = SimpleNamespace(id="1", data={"source": source, "mode": mode})
    return asyncio.run(worker.process(job, "token"))


def test_job_runs_the_requested_sync(monkeypatch):
    calls = []

    def fake_sync(source, mode):
        calls.append((source, mode))
        return {"inserted": 3}

    monkeypatch.setattr(worker, "sync_source", fake_sync)
    assert run_job("startupnest", "incremental") == {"inserted": 3}
    assert calls == [("startupnest", "incremental")]


def test_failed_sync_fails_the_job(monkeypatch):
    def broken_sync(source, mode):
        raise RuntimeError("platform is down")

    monkeypatch.setattr(worker, "sync_source", broken_sync)
    with pytest.raises(RuntimeError):
        run_job()


def test_redis_password_is_added_to_the_url():
    assert worker.redis_url("redis://redis:6379", "a/b") == "redis://:a%2Fb@redis:6379"
    assert worker.redis_url("redis://redis:6379", None) == "redis://redis:6379"
