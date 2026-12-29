import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("pyspark")

from pipeline.ml.personalization import (
    MIN_USERS,
    collaborative_factors,
    collaborative_weight,
    diversify,
    group_by_user,
    recommend,
    recommend_all,
)
from pipeline.ml.personalization_eval import HELD_OUT, simulate_users

IDS = ["hotel-a", "hotel-b", "dev-a", "dev-b", "empty"]
MATRIX = np.array([[1, 0], [0.96, 0.28], [0, 1], [0.28, 0.96], [0, 0]], np.float32)


def test_recommends_what_resembles_the_history_and_says_why():
    results = recommend({0: 1.0}, MATRIX, k=3)
    assert [item for item, _, _ in results] == [1, 3]
    assert {because for _, _, because in results} == {0}


def test_never_recommends_seen_or_own_profiles():
    assert recommend({0: 1.0}, MATRIX, k=3, excluded=[1])[0][0] == 3
    assert recommend({0: 1.0, 1: 1.0, 2: 1.0, 3: 1.0}, MATRIX, k=3) == []


def test_stronger_interest_decides_the_order():
    assert recommend({0: 4.0, 2: 0.7}, MATRIX, k=1)[0][0] == 1
    assert recommend({0: 0.7, 2: 4.0}, MATRIX, k=1)[0][0] == 3


def test_collaborative_suggestion_has_no_source_profile():
    item_factors = np.array([[0], [0], [0], [0], [1]], np.float32)
    results = recommend({0: 1.0}, MATRIX, 1, (), np.array([1], np.float32), item_factors, weight=0.9)
    assert results[0][0] == 4 and results[0][2] is None


def test_collaborative_weight_grows_with_users():
    weights = [collaborative_weight(count) for count in (0, MIN_USERS - 1, MIN_USERS, 200, 10_000)]
    assert weights[:2] == [0, 0]
    assert weights == sorted(weights) and 0 < weights[2] < weights[4] < 0.75


def test_unknown_profiles_are_ignored():
    rows = [("u1", "hotel-a", 1.0), ("u1", "gone", 1.0), ("u2", "gone", 1.0)]
    assert group_by_user(rows, {"hotel-a": 0}) == {"u1": {0: 1.0}}


def test_spark_ranks_for_every_user(spark):
    rows = recommend_all(spark, IDS, MATRIX, {"u1": {0: 1.0}, "u2": {2: 1.0}}, {"u2": [3]}, k=2).collect()
    found = {(row.user_id, row["rank"]): (row.profile_id, row.because_profile_id) for row in rows}
    assert found == {
        ("u1", 1): ("hotel-b", "hotel-a"),
        ("u1", 2): ("dev-b", "hotel-a"),
        ("u2", 1): ("hotel-b", "dev-a"),
    }


def test_no_users_gives_no_recommendations(spark):
    assert recommend_all(spark, IDS, MATRIX, {}, {}, k=2).count() == 0


def test_factors_learn_from_users_with_the_same_taste(spark):
    users = {f"a{i}": {0: 1.0, 1: 1.0} for i in range(8)} | {f"b{i}": {2: 1.0, 3: 1.0} for i in range(8)}
    users["new"] = {0: 1.0}
    user_factors, item_factors = collaborative_factors(spark, users, 5, rank=4)
    scores = item_factors @ user_factors["new"]
    assert scores[1] > scores[3]
    assert scores[4] == 0


def test_held_out_profiles_are_not_in_training():
    profiles = [{"sector": f"s{i % 4}", "skills_offered": [f"k{i % 7}"]} for i in range(200)]
    train, held_out, _ = simulate_users(profiles, 20, seed=1)
    assert all(len(held_out[user]) == HELD_OUT and not held_out[user] & set(train[user]) for user in train)


def test_one_strong_interest_does_not_fill_the_whole_list():
    scores = np.array([0.9, 0.88, 0.86, 0.6, 0.5])
    assert diversify(scores, np.array([0, 0, 0, 1, 1]), k=4) == [0, 1, 3, 2]
    assert diversify(scores, np.array([-1, -1, -1, 1, 1]), k=4) == [0, 1, 2, 3]
