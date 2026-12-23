import logging
import time

import httpx

RETRY_STATUSES = {429, 500, 502, 503, 504}

log = logging.getLogger(__name__)


def get_with_retry(client, url, params=None, attempts=5, backoff=0.5, sleep=time.sleep):
    for attempt in range(1, attempts + 1):
        try:
            response = client.get(url, params=params)
        except httpx.TransportError as error:
            if attempt == attempts:
                raise
            delay = backoff * 2 ** (attempt - 1)
            log.warning("%s failed (%s), retrying in %.1fs", url, error, delay)
        else:
            if response.status_code not in RETRY_STATUSES or attempt == attempts:
                response.raise_for_status()
                return response
            retry_after = response.headers.get("Retry-After")
            delay = float(retry_after) if retry_after else backoff * 2 ** (attempt - 1)
            log.warning("%s returned %s, retrying in %.1fs", url, response.status_code, delay)
        sleep(delay)
