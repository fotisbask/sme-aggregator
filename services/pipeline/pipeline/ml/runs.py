from contextlib import contextmanager

import psycopg
from psycopg.types.json import Jsonb

from ..config import DATABASE_URL


@contextmanager
def ml_run(scenario, params):
    metrics = {}
    with psycopg.connect(DATABASE_URL, autocommit=True) as conn:
        run_id = conn.execute(
            "INSERT INTO ml_runs (scenario, params) VALUES (%s, %s) RETURNING id",
            (scenario, Jsonb(params)),
        ).fetchone()[0]
        try:
            yield run_id, metrics
        except BaseException as error:
            conn.execute(
                "UPDATE ml_runs SET status = 'failed', finished_at = now(), error = %s WHERE id = %s",
                (str(error)[:2000], run_id),
            )
            raise
        conn.execute(
            "UPDATE ml_runs SET status = 'succeeded', finished_at = now(), metrics = %s WHERE id = %s",
            (Jsonb(metrics), run_id),
        )
