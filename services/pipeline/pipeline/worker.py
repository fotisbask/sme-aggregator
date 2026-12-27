import asyncio
import logging

import psycopg
from bullmq import Worker

from .config import DATABASE_URL, REDIS_URL
from .connectors import CONNECTORS, get_connector
from .load import ensure_source
from .sync import run_sync

QUEUE_NAME = "etl"

log = logging.getLogger(__name__)


def register_sources():
    with psycopg.connect(DATABASE_URL, autocommit=True) as conn:
        for connector in CONNECTORS.values():
            ensure_source(conn, connector)


def sync_source(source, mode):
    with psycopg.connect(DATABASE_URL, autocommit=True) as conn:
        stats = run_sync(conn, get_connector(source), mode)
    return dict(stats) if stats is not None else None


async def process(job, token):
    source, mode = job.data["source"], job.data["mode"]
    log.info("job %s: %s sync of %s started", job.id, mode, source)
    try:
        stats = await asyncio.to_thread(sync_source, source, mode)
    except Exception:
        log.exception("job %s failed", job.id)
        raise
    log.info("job %s: finished %s", job.id, stats)
    return stats


async def serve():
    register_sources()
    worker = Worker(QUEUE_NAME, process, {"connection": REDIS_URL})
    log.info("waiting for jobs on queue %r, press Ctrl+C to stop", QUEUE_NAME)
    try:
        await asyncio.Event().wait()
    finally:
        await worker.close()


def run_worker():
    try:
        asyncio.run(serve())
    except KeyboardInterrupt:
        log.info("worker stopped")
