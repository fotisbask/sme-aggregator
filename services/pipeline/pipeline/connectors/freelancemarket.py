import csv
import io
from datetime import datetime, timezone
from pathlib import Path

import httpx

from ..config import MOCK_SOURCES_URL
from ..models import Profile
from ..normalize import (
    clean_text,
    drop_empty,
    normalize_languages,
    normalize_list,
    normalize_sector,
    normalize_skills,
    region_for_city,
    split,
)
from .base import Connector
from .http import get_with_retry


class FreelanceMarketConnector(Connector):
    key = "freelancemarket"
    name = "FreelanceMarket"
    url = "https://freelancemarket.example"
    supports_incremental = False

    def __init__(self, base_url=MOCK_SOURCES_URL, csv_path=None, client=None):
        self.endpoint = f"{base_url.rstrip('/')}/freelancemarket/exports/freelancers.csv"
        self.csv_path = Path(csv_path) if csv_path else None
        self.client = client or httpx.Client(timeout=30)

    def extract(self, since):
        if self.csv_path:
            text = self.csv_path.read_text(encoding="utf-8")
        else:
            response = get_with_retry(self.client, self.endpoint)
            response.encoding = "utf-8"
            text = response.text
        yield from csv.DictReader(io.StringIO(text))

    def transform(self, raw):
        city = clean_text((raw.get("location") or "").split(",")[0])
        headline = clean_text(raw.get("headline"))
        rate = clean_text(raw.get("hourly_rate_eur"))
        updated = clean_text(raw.get("updated_on"))
        return Profile(
            external_id=clean_text(raw.get("freelancer_ref")),
            type="freelancer",
            name=clean_text(raw.get("display_name")),
            profile_url=clean_text(raw.get("profile_link")),
            description=clean_text(raw.get("bio")),
            sector=normalize_sector(raw.get("primary_category")),
            region=region_for_city(city),
            services=normalize_list(split(raw.get("services"), "|")),
            skills_offered=normalize_skills(split(raw.get("skills"), "|")),
            skills_needed=normalize_skills(split(raw.get("looking_for"), "|")),
            languages=normalize_languages(split(raw.get("languages"), ";")),
            keywords=normalize_list([headline]),
            public_contact=drop_empty({"profile": clean_text(raw.get("profile_link"))}),
            attributes=drop_empty({
                "headline": headline,
                "city": city,
                "hourly_rate_eur": float(rate) if rate else None,
            }),
            source_updated_at=(
                datetime.strptime(updated, "%d/%m/%Y").replace(tzinfo=timezone.utc) if updated else None
            ),
        )

    def close(self):
        self.client.close()
