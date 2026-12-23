import json
from datetime import datetime, timezone

import httpx
import pytest

from pipeline.connectors import FreelanceMarketConnector, SmeHubConnector, StartupNestConnector, get_connector
from pipeline.connectors.http import get_with_retry

SME_RECORD = {
    "company_id": 1000,
    "legal_name": "Olympus  Suites",
    "about": "Olympus Suites is a small business based in Larissa.",
    "industry": "Hospitality & Tourism",
    "city": "Larissa",
    "region": "Thessaly",
    "offerings": ["Wine tasting tours", "event hosting"],
    "capabilities": ["hospitality"],
    "looking_for": ["web development", "seo"],
    "employees": "1-9",
    "languages": ["el", "en"],
    "tags": ["tourism"],
    "website": "https://olympus-suites.example",
    "contact_email": "info@olympus-suites.example",
    "last_modified": "2026-11-02T10:00:00Z",
}

STARTUP_RECORD = {
    "id": "sn_00001",
    "startup": {"name": "AgroFlow", "pitch": "AgroFlow is building a crop monitoring app.", "stage": "seed", "domain": "agritech"},
    "location": {"city": "Patras", "country": "GR"},
    "team_size": 3,
    "team_strengths": "Backend, ML",
    "seeking": [{"role": "Growth marketing", "type": "cofounder"}, {"role": "UI/UX", "type": "freelancer"}],
    "products": ["crop monitoring app"],
    "public_links": {"profile": "https://startupnest.example/s/agroflow-1", "website": "https://agroflow.example"},
    "updated": 1764000000,
}

CSV_EXPORT = (
    "freelancer_ref,display_name,headline,bio,primary_category,skills,services,looking_for,location,"
    "hourly_rate_eur,languages,profile_link,updated_on\n"
    'FM-000001,Maria P.,Product designer,Product designer with 5 years of experience.,Design & Creative,'
    'UI/UX Design|Branding,website design,Contracts,"Patras, Greece",35,Greek;English,'
    "https://freelancemarket.example/f/1,17/10/2026\n"
)


def client_for(handler):
    return httpx.Client(transport=httpx.MockTransport(handler))


def test_smehub_transform_maps_to_common_schema():
    profile = SmeHubConnector(client=client_for(lambda r: None)).transform(SME_RECORD)
    profile.validate()
    assert profile.external_id == "1000"
    assert profile.type == "sme"
    assert profile.name == "Olympus Suites"
    assert profile.sector == "Tourism & Hospitality"
    assert profile.region == "Thessaly"
    assert profile.services == ["event hosting", "wine tasting tours"]
    assert profile.skills_needed == ["seo", "web development"]
    assert profile.profile_url == "https://smehub.example/companies/1000"
    assert profile.source_updated_at == datetime(2026, 11, 2, 10, tzinfo=timezone.utc)


def test_smehub_follows_pages_and_sends_since():
    requests = []

    def handler(request):
        requests.append(request.url.params)
        page = int(request.url.params["page"])
        return httpx.Response(200, json={"data": [{"company_id": page}], "meta": {"total_pages": 2}})

    connector = SmeHubConnector(base_url="http://mock", client=client_for(handler))
    since = datetime(2026, 12, 1, tzinfo=timezone.utc)
    records = list(connector.extract(since))
    assert records == [{"company_id": 1}, {"company_id": 2}]
    assert requests[0]["updated_since"] == since.isoformat()


def test_startupnest_transform_handles_nested_fields():
    profile = StartupNestConnector(client=client_for(lambda r: None)).transform(STARTUP_RECORD)
    profile.validate()
    assert profile.type == "young_entrepreneur"
    assert profile.sector == "Agrifood"
    assert profile.region == "Western Greece"
    assert profile.skills_offered == ["backend development", "machine learning"]
    assert profile.skills_needed == ["digital marketing", "ux design"]
    assert profile.company_size == "1-9"
    assert profile.source_updated_at == datetime.fromtimestamp(1764000000, tz=timezone.utc)


def test_startupnest_follows_cursor():
    pages = {None: {"items": [{"id": "a"}], "next_cursor": "c2"}, "c2": {"items": [{"id": "b"}], "next_cursor": None}}

    def handler(request):
        return httpx.Response(200, json=pages[request.url.params.get("cursor")])

    records = list(StartupNestConnector(base_url="http://mock", client=client_for(handler)).extract(None))
    assert [r["id"] for r in records] == ["a", "b"]


def test_freelancemarket_reads_csv_export():
    connector = FreelanceMarketConnector(
        base_url="http://mock",
        client=client_for(lambda r: httpx.Response(200, text=CSV_EXPORT)),
    )
    [raw] = list(connector.extract(None))
    profile = connector.transform(raw)
    profile.validate()
    assert profile.type == "freelancer"
    assert profile.skills_offered == ["graphic design", "ux design"]
    assert profile.skills_needed == ["legal advice"]
    assert profile.languages == ["el", "en"]
    assert profile.region == "Western Greece"
    assert profile.attributes["hourly_rate_eur"] == 35.0
    assert profile.source_updated_at == datetime(2026, 10, 17, tzinfo=timezone.utc)


def test_freelancemarket_reads_local_file(tmp_path):
    path = tmp_path / "export.csv"
    path.write_text(CSV_EXPORT, encoding="utf-8")
    connector = FreelanceMarketConnector(csv_path=path, client=client_for(lambda r: None))
    assert [r["freelancer_ref"] for r in connector.extract(None)] == ["FM-000001"]


def test_retry_after_rate_limit():
    responses = iter([httpx.Response(429, headers={"Retry-After": "1"}), httpx.Response(503), httpx.Response(200, json={})])
    delays = []
    response = get_with_retry(client_for(lambda r: next(responses)), "http://mock", sleep=delays.append)
    assert response.status_code == 200
    assert delays == [1.0, 1.0]


def test_retry_gives_up_after_attempts():
    with pytest.raises(httpx.HTTPStatusError):
        get_with_retry(client_for(lambda r: httpx.Response(503)), "http://mock", attempts=3, sleep=lambda s: None)


def test_client_errors_are_not_retried():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(404, content=json.dumps({"error": "not found"}))

    with pytest.raises(httpx.HTTPStatusError):
        get_with_retry(client_for(handler), "http://mock", sleep=lambda s: None)
    assert len(calls) == 1


def test_unknown_connector():
    with pytest.raises(ValueError):
        get_connector("myspace")
