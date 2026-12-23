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
    parse_iso_datetime,
    region_for_city,
)
from .base import Connector
from .http import get_with_retry


class SmeHubConnector(Connector):
    key = "smehub"
    name = "SME Hub"
    url = "https://smehub.example"

    def __init__(self, base_url=MOCK_SOURCES_URL, page_size=100, client=None):
        self.endpoint = f"{base_url.rstrip('/')}/smehub/api/v2/companies"
        self.page_size = page_size
        self.client = client or httpx.Client(timeout=10)

    def extract(self, since):
        page = 1
        while True:
            params = {"page": page, "page_size": self.page_size}
            if since:
                params["updated_since"] = since.isoformat()
            body = get_with_retry(self.client, self.endpoint, params).json()
            yield from body["data"]
            if page >= body["meta"]["total_pages"]:
                return
            page += 1

    def transform(self, raw):
        company_id = clean_text(raw.get("company_id"))
        city = clean_text(raw.get("city"))
        return Profile(
            external_id=company_id,
            type="sme",
            name=clean_text(raw.get("legal_name")),
            profile_url=f"{self.url}/companies/{company_id}",
            description=clean_text(raw.get("about")),
            sector=normalize_sector(raw.get("industry")),
            region=region_for_city(city) or clean_text(raw.get("region")) or None,
            services=normalize_list(raw.get("offerings")),
            skills_offered=normalize_skills(raw.get("capabilities")),
            skills_needed=normalize_skills(raw.get("looking_for")),
            languages=normalize_languages(raw.get("languages")),
            keywords=normalize_list(raw.get("tags")),
            company_size=clean_text(raw.get("employees")) or None,
            public_contact=drop_empty({"website": raw.get("website"), "email": raw.get("contact_email")}),
            attributes=drop_empty({"city": city, "industry": raw.get("industry")}),
            source_updated_at=parse_iso_datetime(raw.get("last_modified")),
        )

    def close(self):
        self.client.close()
