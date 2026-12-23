from datetime import datetime, timezone

import httpx

from ..config import MOCK_SOURCES_URL
from ..models import Profile
from ..normalize import (
    clean_text,
    drop_empty,
    normalize_list,
    normalize_sector,
    normalize_skills,
    region_for_city,
    size_bucket,
    split,
)
from .base import Connector
from .http import get_with_retry


class StartupNestConnector(Connector):
    key = "startupnest"
    name = "StartupNest"
    url = "https://startupnest.example"

    def __init__(self, base_url=MOCK_SOURCES_URL, limit=100, client=None):
        self.endpoint = f"{base_url.rstrip('/')}/startupnest/v1/startups"
        self.limit = limit
        self.client = client or httpx.Client(timeout=10)

    def extract(self, since):
        cursor = None
        while True:
            params = {"limit": self.limit}
            if since:
                params["updated_after"] = int(since.timestamp())
            if cursor:
                params["cursor"] = cursor
            body = get_with_retry(self.client, self.endpoint, params).json()
            yield from body["items"]
            cursor = body.get("next_cursor")
            if not cursor:
                return

    def transform(self, raw):
        startup = raw.get("startup") or {}
        location = raw.get("location") or {}
        links = raw.get("public_links") or {}
        updated = raw.get("updated")
        return Profile(
            external_id=clean_text(raw.get("id")),
            type="young_entrepreneur",
            name=clean_text(startup.get("name")),
            profile_url=clean_text(links.get("profile")),
            description=clean_text(startup.get("pitch")),
            sector=normalize_sector(startup.get("domain")),
            region=region_for_city(location.get("city")),
            services=normalize_list(raw.get("products")),
            skills_offered=normalize_skills(split(raw.get("team_strengths"), ",")),
            skills_needed=normalize_skills(item.get("role") for item in raw.get("seeking") or []),
            company_size=size_bucket(raw.get("team_size")),
            public_contact=drop_empty({"website": links.get("website")}),
            attributes=drop_empty({
                "stage": startup.get("stage"),
                "domain": startup.get("domain"),
                "city": clean_text(location.get("city")),
                "seeking": raw.get("seeking"),
            }),
            source_updated_at=datetime.fromtimestamp(updated, tz=timezone.utc) if updated is not None else None,
        )

    def close(self):
        self.client.close()
