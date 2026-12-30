import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("pyspark")

from pipeline.ml.features import search_terms
from pipeline.ml.search_eval import compare, lexical_scores, load_queries, spread
from pipeline.ml.search_index import COMMON_QUERIES, as_vector, changed_profiles, need_text, offer_text, text_hash

PROFILE = {
    "type": "freelancer", "sector": "Marketing", "description": "I write.", "services": ["blog articles"],
    "skills_offered": ["copywriting"], "skills_needed": ["seo"],
}


def test_offer_and_need_are_kept_apart():
    assert offer_text(PROFILE) == "Freelancer. Sector: Marketing. Services: blog articles. Skills: copywriting"
    assert need_text(PROFILE) == "Skills: seo"
    assert need_text({**PROFILE, "skills_needed": []}) is None


def test_description_is_used_only_when_nothing_else_exists():
    assert offer_text({**PROFILE, "services": [], "skills_offered": []}).endswith("I write.")


def test_only_changed_profiles_are_encoded_again():
    class Row(dict):
        asDict = dict.copy

    row = Row(PROFILE, id="a")
    assert changed_profiles([row], {}) == [row]
    assert changed_profiles([row], {"a": text_hash(PROFILE)}) == []
    assert changed_profiles([row], {"a": text_hash({**PROFILE, "skills_needed": []})}) == [row]


def test_vectors_are_written_for_postgres():
    assert as_vector([0.5, -1]) == "[0.5,-1]"
    assert as_vector(None) is None


def test_inverted_index_has_unit_length_profiles(spark):
    rows = [("a", "Olive Co", "We sell oil", None, ["olive oil"], []), ("b", "Dev", "We code", "IT", [], ["web"])]
    schema = "id string, name string, description string, sector string, services array<string>, skills_offered array<string>"
    idf, weights = search_terms(spark.createDataFrame(rows, schema))
    assert "olive" in dict(idf) and "we" not in dict(idf)
    for profile in ("a", "b"):
        assert sum(weight**2 for _, id_, weight in weights if id_ == profile) == pytest.approx(1)


def test_lexical_scores_reward_matching_words():
    postings = {"web": [("a", 1.0)], "design": [("b", 1.0)]}
    scores = lexical_scores("Web design-er", {"web": 2.0, "design": 1.0}, postings, {"a": 0, "b": 1})
    assert scores[0] > scores[1] > 0


def test_background_correction_removes_a_profile_that_matches_everything():
    profiles = [{"skills_offered": [skill], "services": [], "skills_needed": []} for skill in ["hub", *["seo"] * 10]]
    queries = [{"split": split, "kind": "el", "skills": ["seo"], "services": []} for split in ("tune", "test")]
    semantic = np.array([[0.9, *[0.1] * 10], [0.9, *[0.2] * 10]])
    results = compare(queries, profiles, [np.zeros(11)] * 2, semantic, np.array([0.9, *[0.1] * 10]))
    assert results["embeddings"]["test"] < results["embeddings, corrected"]["test"] == 1.0


def test_spread_handles_equal_scores():
    assert spread(np.array([2.0, 2.0])).tolist() == [0, 0]
    assert spread(np.array([1.0, 3.0, 2.0])).tolist() == [0, 1, 0.5]


def test_background_queries_are_never_test_queries():
    common = set(COMMON_QUERIES.read_text(encoding="utf-8").splitlines())
    assert common == {query["query"] for query in load_queries() if query["split"] == "tune"}
