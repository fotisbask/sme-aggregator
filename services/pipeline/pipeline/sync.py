import logging
from collections import Counter

from .load import deactivate_missing, ensure_source, finish_run, last_watermark, start_run, upsert_profile
from .models import InvalidProfile

log = logging.getLogger(__name__)

MODES = ("full", "incremental")


def run_sync(conn, connector, mode):
    if mode not in MODES:
        raise ValueError(f"mode must be one of {MODES}")
    source_id, enabled = ensure_source(conn, connector)
    if not enabled:
        log.info("%s is disabled, skipping", connector.key)
        return None

    since = last_watermark(conn, source_id) if mode == "incremental" and connector.supports_incremental else None
    run_id = start_run(conn, source_id, mode)
    stats = Counter(inserted=0, updated=0, unchanged=0, rejected=0, deactivated=0)
    seen = set()
    watermark = since

    try:
        with conn.transaction():
            for raw in connector.extract(since):
                try:
                    profile = connector.transform(raw)
                    profile.validate()
                except (InvalidProfile, KeyError, TypeError, ValueError) as error:
                    stats["rejected"] += 1
                    log.warning("%s: rejected record: %s", connector.key, error)
                    continue
                if profile.external_id in seen:
                    continue
                seen.add(profile.external_id)
                stats[upsert_profile(conn, source_id, profile)] += 1
                if profile.source_updated_at and (watermark is None or profile.source_updated_at > watermark):
                    watermark = profile.source_updated_at

            if mode == "full":
                if seen:
                    stats["deactivated"] = deactivate_missing(conn, source_id, seen)
                else:
                    log.warning("%s: full sync returned no valid profiles, nothing deactivated", connector.key)
    except Exception as error:
        finish_run(conn, run_id, "failed", stats, error=str(error))
        raise
    finally:
        connector.close()

    finish_run(conn, run_id, "succeeded", stats, watermark=watermark)
    return stats
