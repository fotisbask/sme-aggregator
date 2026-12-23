from datetime import datetime, timezone

import pytest

from pipeline.models import InvalidProfile, Profile


def make_profile(**overrides):
    values = {
        "external_id": "1",
        "type": "sme",
        "name": "Aegean Stays",
        "profile_url": "https://smehub.example/companies/1",
        "skills_offered": ["hospitality"],
    }
    return Profile(**{**values, **overrides})


def test_valid_profile_passes():
    make_profile().validate()


@pytest.mark.parametrize(
    "overrides",
    [
        {"external_id": ""},
        {"type": "unicorn"},
        {"name": "   "},
        {"profile_url": "smehub.example/1"},
        {"source_updated_at": datetime(2026, 1, 1)},
    ],
)
def test_invalid_profiles_are_rejected(overrides):
    with pytest.raises(InvalidProfile):
        make_profile(**overrides).validate()


def test_hash_ignores_source_timestamp():
    first = make_profile(source_updated_at=datetime(2026, 1, 1, tzinfo=timezone.utc))
    second = make_profile(source_updated_at=datetime(2026, 6, 1, tzinfo=timezone.utc))
    assert first.content_hash() == second.content_hash()


def test_hash_changes_with_content():
    assert make_profile().content_hash() != make_profile(skills_offered=["sales"]).content_hash()
