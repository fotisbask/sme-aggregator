import pytest

pytest.importorskip("pyspark")

from pipeline.ml.features import tfidf_vectors
from pipeline.ml.similarity import sector_agreement, top_similar

SCHEMA = """
id string, name string, description string, sector string,
services array<string>, skills_offered array<string>, city string
"""
ROWS = [
    ("h1", "Blue Hotel", "Blue Hotel is in Chios. Rooms for guests", "Tourism", ["guest rooms"], ["hospitality"], "Chios"),
    ("h2", "Sun Suites", "Sun Suites is in Patras. Rooms with a sea view", "Tourism", ["guest rooms"], ["hospitality"], "Patras"),
    ("d1", "Maria", "Developer of websites", "Software", ["website development"], ["web development"], "Chios"),
    ("d2", "Nikos", "Developer of mobile apps", "Software", ["website development"], ["web development"], None),
]


@pytest.fixture(scope="module")
def profiles(spark):
    return spark.createDataFrame(ROWS, SCHEMA)


@pytest.fixture(scope="module")
def similar(spark, profiles):
    vectors, _ = tfidf_vectors(profiles, min_df=1, max_df=0.9)
    return top_similar(spark, vectors, k=2)


def test_name_and_city_are_not_features(profiles):
    _, vocabulary = tfidf_vectors(profiles, min_df=1, max_df=0.9)
    assert not {"blue", "suites", "chios", "patras"} & set(vocabulary)
    assert {"web_development", "rooms"} <= set(vocabulary)


def test_most_similar_profile_does_the_same_job(similar):
    best = {row.profile_id: row.similar_profile_id for row in similar.collect() if row["rank"] == 1}
    assert best == {"h1": "h2", "h2": "h1", "d1": "d2", "d2": "d1"}


def test_scores_are_cosine_similarities_in_order(similar):
    by_profile = {}
    for row in similar.orderBy("rank").collect():
        assert row.profile_id != row.similar_profile_id
        assert 0 < row.score <= 1.0001
        by_profile.setdefault(row.profile_id, []).append(row.score)
    assert all(scores == sorted(scores, reverse=True) for scores in by_profile.values())


def test_sector_agreement_against_random_baseline(similar, profiles):
    best = similar.where("rank = 1")
    agreement, baseline = sector_agreement(best, profiles)
    assert agreement == 1.0
    assert baseline == pytest.approx(1 / 3)
