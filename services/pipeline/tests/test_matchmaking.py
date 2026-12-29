import pytest

pytest.importorskip("pyspark")

from pipeline.ml.features import tfidf_vectors
from pipeline.ml.matchmaking import WEIGHTS, evaluate, need_coverage, score_pairs, top_partners

SCHEMA = """
id string, name string, description string, region string, services array<string>,
skills_offered array<string>, skills_needed array<string>, city string
"""


def row(id, offers, needs, region="Crete"):
    return (id, id, "Small business with clients", region, [], offers, needs, None)


ROWS = [
    row("hotel", ["hospitality"], ["web development", "seo"]),
    row("both", ["web development", "seo"], []),
    row("mutual", ["web development", "seo"], ["hospitality"]),
    row("partial", ["seo"], []),
    row("remote", ["web development", "seo"], [], region="Attica"),
    row("baker", ["food production"], []),
]


@pytest.fixture(scope="module")
def profiles(spark):
    return spark.createDataFrame(ROWS, SCHEMA).cache()


@pytest.fixture(scope="module")
def coverage(profiles):
    return need_coverage(profiles).cache()


@pytest.fixture(scope="module")
def partners(profiles, coverage):
    vectors, _ = tfidf_vectors(profiles, min_df=1, max_df=0.99)
    return top_partners(score_pairs(vectors, coverage), k=10).cache()


def ranked(partners, profile_id):
    return partners.where(partners.profile_id == profile_id).orderBy("rank").collect()


def test_partner_that_also_needs_me_comes_first(partners):
    order = [r.partner_id for r in ranked(partners, "hotel")]
    assert order == ["mutual", "both", "remote", "partial"]


def test_match_is_explained_in_both_directions(partners):
    best = ranked(partners, "hotel")[0]
    assert best.partner_offers == ["seo", "web development"]
    assert best.partner_needs == ["hospitality"]


def test_profile_without_needs_gets_possible_clients(partners):
    [client] = ranked(partners, "both")
    assert client.partner_id == "hotel"
    assert client.partner_offers == []
    assert client.score >= WEIGHTS["needs"] + WEIGHTS["mutual"]


def test_unrelated_profile_has_no_partners(partners):
    assert ranked(partners, "baker") == []


def test_scores_stay_between_zero_and_one(partners):
    assert sum(WEIGHTS.values()) == pytest.approx(1.0)
    assert all(0 < r.score <= 1.0001 for r in partners.collect())


def test_evaluation_compares_with_random_choice(profiles, coverage, partners):
    metrics = evaluate(profiles, coverage, partners)
    assert metrics["needs_covered"] > metrics["random_baseline"]
    assert metrics["profiles_with_partners"] == pytest.approx(5 / 6, abs=1e-3)
