import pytest

pytest.importorskip("pyspark")

from pipeline.ml.clustering import (
    choose_k,
    describe_clusters,
    fit_best,
    label_clusters,
    sector_purity,
    with_content,
)
from pipeline.ml.features import SECTOR_PREFIX, tfidf_vectors

SCHEMA = """
id string, name string, description string, sector string,
services array<string>, skills_offered array<string>, city string
"""


def hotel(i):
    return (f"h{i}", f"h{i}", "Rooms and breakfast for guests", "Tourism", ["guest rooms"], ["hospitality"], None)


def developer(i):
    return (f"d{i}", f"d{i}", "Websites and online stores", "Software", ["website design"], ["web development"], None)


@pytest.fixture(scope="module")
def clustered(spark):
    rows = [hotel(i) for i in range(6)] + [developer(i) for i in range(4)]
    vectors, vocabulary = tfidf_vectors(spark.createDataFrame(rows, SCHEMA), min_df=1, max_df=0.9, include_sector=True)
    vectors = vectors.cache()
    score, model = fit_best(vectors, k=2, seeds=(1, 2))
    return score, model, vocabulary, model.transform(vectors).cache()


def test_sector_is_an_optional_feature(clustered, spark):
    _, _, vocabulary, _ = clustered
    assert f"{SECTOR_PREFIX}Tourism" in vocabulary
    _, without = tfidf_vectors(spark.createDataFrame([hotel(1), developer(1)], SCHEMA), min_df=1, max_df=0.9)
    assert not any(word.startswith(SECTOR_PREFIX) for word in without)


def test_different_businesses_end_up_in_different_clusters(clustered):
    score, _, _, members = clustered
    groups = {}
    for row in members.collect():
        groups.setdefault(row.prediction, set()).add(row.id[0])
    assert sorted(groups.values(), key=str) == [{"d"}, {"h"}]
    assert score > 0.8
    assert sector_purity(members) == 1.0


def test_clusters_are_numbered_by_size_and_described(clustered):
    _, model, vocabulary, members = clustered
    first, second = label_clusters(describe_clusters(model, vocabulary, members))
    assert (first[1], first[2]) == (0, "Tourism")
    assert (second[1], second[2]) == (1, "Software")
    assert "web development" in second[3]
    assert not any(term.startswith(SECTOR_PREFIX) for term in first[3] + second[3])


def test_profile_without_any_known_word_is_left_out(spark):
    empty = ("e1", "e1", "", None, [], [], None)
    rows = [hotel(i) for i in range(3)] + [developer(i) for i in range(3)] + [empty]
    vectors, _ = tfidf_vectors(spark.createDataFrame(rows, SCHEMA), min_df=1, max_df=0.9, include_sector=True)
    usable = with_content(vectors).cache()
    assert "e1" not in {row.id for row in usable.collect()}
    fit_best(usable, k=2, seeds=(1,))


def test_clusters_of_the_same_sector_get_distinct_labels():
    labels = [label for _, _, label, _ in label_clusters([(0, 0, "IT", ["seo"]), (1, 1, "IT", ["ml"]), (2, 2, "Energy", [])])]
    assert labels == ["IT: seo", "IT: ml", "Energy"]


def test_smallest_k_close_to_the_best_score_is_chosen():
    assert choose_k({8: 0.10, 12: 0.28, 16: 0.34, 20: 0.37}) == 16
    assert choose_k({8: 0.40, 12: 0.28}) == 8
