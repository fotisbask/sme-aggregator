from datetime import datetime, timezone

from pipeline.normalize import (
    clean_text,
    drop_empty,
    normalize_languages,
    normalize_list,
    normalize_sector,
    normalize_skills,
    parse_iso_datetime,
    region_for_city,
    size_bucket,
    split,
)


def test_clean_text_collapses_whitespace():
    assert clean_text("  Aegean \n  Stays ") == "Aegean Stays"
    assert clean_text(None) == ""


def test_skill_variants_map_to_one_name():
    assert normalize_skills(["Web Dev", "web development", "Frontend"]) == ["web development"]
    assert normalize_skills(["UI/UX Design", "ML", "Bookkeeping"]) == ["accounting", "machine learning", "ux design"]


def test_unknown_skills_are_kept_in_lowercase():
    assert normalize_skills([" Drone Piloting "]) == ["drone piloting"]


def test_empty_values_are_dropped():
    assert normalize_skills(["", "  ", None]) == []
    assert normalize_list(["Event Hosting", "event hosting", ""]) == ["event hosting"]


def test_sector_aliases_across_sources():
    assert normalize_sector("Hospitality & Tourism") == "Tourism & Hospitality"
    assert normalize_sector("traveltech") == "Tourism & Hospitality"
    assert normalize_sector("space mining") == "Space Mining"
    assert normalize_sector("") is None


def test_region_from_city():
    assert region_for_city(" Patras ") == "Western Greece"
    assert region_for_city("Atlantis") is None


def test_languages_to_codes():
    assert normalize_languages(["Greek", "English", "el"]) == ["el", "en"]


def test_size_bucket():
    assert size_bucket(3) == "1-9"
    assert size_bucket(49) == "10-49"
    assert size_bucket(None) is None


def test_parse_iso_datetime_with_z_suffix():
    assert parse_iso_datetime("2026-11-02T10:00:00Z") == datetime(2026, 11, 2, 10, tzinfo=timezone.utc)
    assert parse_iso_datetime(None) is None


def test_split_and_drop_empty():
    assert split("a|b", "|") == ["a", "b"]
    assert split("", "|") == []
    assert drop_empty({"a": 1, "b": "", "c": None, "d": []}) == {"a": 1}
