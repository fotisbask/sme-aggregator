import numpy as np

from .features import PROFILES_QUERY, tfidf_vectors
from .personalization import (
    BOOKMARK_WEIGHT,
    collaborative_factors,
    collaborative_weight,
    profile_matrix,
    recommend,
)
from .spark import create_session, read_query

GROUPS = 25
NOISE = 0.25
HELD_OUT = 3


def simulate_users(profiles, count, seed):
    rng = np.random.default_rng(seed)
    sectors = np.array([profile["sector"] or "" for profile in profiles])
    names = sorted(set(sectors) - {""})
    popularity = rng.permutation(1 / np.arange(1, len(profiles) + 1) ** 0.5)
    groups = []
    for _ in range(GROUPS):
        taste = np.zeros(len(profiles))
        for sector in rng.choice(names, 2, replace=False):
            members = np.flatnonzero(sectors == sector)
            skills = sorted({skill for i in members for skill in profiles[i]["skills_offered"]})
            liked = set(rng.choice(skills, min(3, len(skills)), replace=False)) if skills else set()
            taste[members] = [1 + 4 * len(liked & set(profiles[i]["skills_offered"])) for i in members]
        taste *= popularity
        groups.append(taste / taste.sum())
    noise = popularity / popularity.sum()

    train, held_out, ideal = {}, {}, {}
    for user in range(count):
        taste = groups[rng.integers(GROUPS)]
        chance = (1 - NOISE) * taste + NOISE * noise
        size = HELD_OUT + int(rng.integers(3, 12))
        items = rng.choice(len(profiles), size, replace=False, p=chance)
        weights = np.where(rng.random(size) < 0.3, BOOKMARK_WEIGHT, 1.0)
        name = f"u{user:05}"
        held_out[name] = set(items[:HELD_OUT].tolist())
        train[name] = {int(item): float(weight) for item, weight in zip(items[HELD_OUT:], weights[HELD_OUT:])}
        ideal[name] = [(int(i),) for i in np.argsort(-taste, kind="stable") if i not in train[name]]
    return train, held_out, ideal


def recall(results, held_out):
    return float(np.mean([len({item for item, *_ in results[user]} & real) / len(real) for user, real in held_out.items()]))


def popular(train, size, k):
    counts = np.zeros(size)
    for history in train.values():
        counts[list(history)] += 1
    order = np.argsort(-counts, kind="stable")
    return {user: [(int(i),) for i in order if i not in history][:k] for user, history in train.items()}


def evaluate(spark, profiles, matrix, count, k=10, seed=11):
    train, held_out, ideal = simulate_users(profiles, count, seed)
    user_factors, item_factors = collaborative_factors(spark, train, len(profiles))
    scores = {"random": k / len(profiles), "popular": recall(popular(train, len(profiles), k), held_out)}
    weights = {"content": 0.0, "collaborative": 1.0, "combined": collaborative_weight(count)}
    for name, weight in weights.items():
        results = {
            user: recommend(history, matrix, k, (), user_factors[user], item_factors, weight)
            for user, history in train.items()
        }
        scores[name] = recall(results, held_out)
    scores["ideal"] = recall({user: items[:k] for user, items in ideal.items()}, held_out)
    return scores


def run_evaluation(counts=(30, 100, 400, 1500), seeds=(11, 12, 13, 14, 15)):
    spark = create_session("personalization-evaluation")
    try:
        frame = read_query(spark, PROFILES_QUERY).cache()
        vectors, _ = tfidf_vectors(frame)
        ids, matrix = profile_matrix(vectors)
        by_id = {row.id: row.asDict() for row in frame.collect()}
        profiles = [by_id[profile] for profile in ids]
        results = {}
        for count in counts:
            runs = [evaluate(spark, profiles, matrix, count, seed=seed) for seed in seeds]
            results[count] = {name: float(np.mean([run[name] for run in runs])) for name in runs[0]}
        return results
    finally:
        spark.stop()
