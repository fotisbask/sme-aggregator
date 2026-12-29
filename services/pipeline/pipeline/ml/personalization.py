from collections import defaultdict

import numpy as np
from pyspark.ml.recommendation import ALS
from pyspark.sql import functions as F

from .features import PROFILES_QUERY, tfidf_vectors
from .runs import ml_run
from .spark import append_table, create_session, read_query

BOOKMARK_WEIGHT = 3.0
HALF_LIFE_DAYS = 30.0
MAX_COLLABORATIVE_WEIGHT = 0.75
HALF_WEIGHT_USERS = 50
MIN_USERS = 30
REPEATED_SOURCE_FACTOR = 0.8

INTERACTIONS_QUERY = f"""
SELECT user_id::text AS user_id, profile_id::text AS profile_id, sum(weight)::float8 AS weight
FROM (
  SELECT user_id, profile_id,
         {BOOKMARK_WEIGHT} * power(0.5, extract(epoch FROM now() - created_at) / 86400 / {HALF_LIFE_DAYS}) AS weight
  FROM bookmarks
  UNION ALL
  SELECT user_id, profile_id,
         log(2, 1 + views) * power(0.5, extract(epoch FROM now() - last_viewed_at) / 86400 / {HALF_LIFE_DAYS})
  FROM profile_views
) events
JOIN users ON users.id = events.user_id AND users.personalized
JOIN profiles ON profiles.id = events.profile_id AND profiles.is_active
GROUP BY user_id, profile_id
"""
OWNERS_QUERY = "SELECT owner_id::text AS user_id, id::text AS profile_id FROM profiles WHERE owner_id IS NOT NULL"


def collaborative_weight(user_count):
    if user_count < MIN_USERS:
        return 0.0
    return MAX_COLLABORATIVE_WEIGHT * user_count / (user_count + HALF_WEIGHT_USERS)


def profile_matrix(vectors):
    rows = vectors.select("id", "features").collect()
    return [row.id for row in rows], np.array([row.features.toArray() for row in rows], dtype=np.float32)


def group_by_user(rows, positions):
    users = defaultdict(dict)
    for user, profile, weight in rows:
        if profile in positions:
            users[user][positions[profile]] = float(weight)
    return dict(users)


# Συνεργατικό (ALS): μαθαίνει από χρήστες με παρόμοιο ιστορικό.
# Με λίγους χρήστες δεν βοηθάει, από 400 και πάνω περνάει το περιεχόμενο.
def collaborative_factors(spark, users, profile_count, rank=16, regularization=0.1, alpha=10.0, seed=7):
    names = sorted(users)
    rows = [(i, item, weight) for i, name in enumerate(names) for item, weight in users[name].items()]
    ratings = spark.createDataFrame(rows, "user int, item int, rating double")
    model = ALS(
        rank=rank, maxIter=12, regParam=regularization, alpha=alpha, implicitPrefs=True, seed=seed,
        userCol="user", itemCol="item", ratingCol="rating",
    ).fit(ratings)
    user_factors = np.zeros((len(names), rank), np.float32)
    item_factors = np.zeros((profile_count, rank), np.float32)
    for matrix, frame in ((user_factors, model.userFactors), (item_factors, model.itemFactors)):
        for row in frame.collect():
            matrix[row.id] = row.features
    return dict(zip(names, user_factors)), item_factors


def scale(scores):
    top = scores.max(initial=0)
    return np.maximum(scores, 0) / top if top > 0 else np.zeros_like(scores)


# Περιεχόμενο: προτείνει όσα μοιάζουν με αυτά που είδες. Δουλεύει και με έναν μόνο χρήστη.
# Ο συνδυασμός των δύο βγήκε πρώτος στις δοκιμές, γι' αυτό τον κρατήσαμε.
def recommend(history, matrix, k, excluded=(), user_factors=None, item_factors=None, weight=0.0):
    seen = np.fromiter(history, dtype=np.int64)
    influence = matrix[seen] @ matrix.T * np.fromiter(history.values(), dtype=np.float32)[:, None]
    content = scale(influence.sum(axis=0))
    collaborative = scale(item_factors @ user_factors) if weight > 0 else np.zeros_like(content)
    scores = (1 - weight) * content + weight * collaborative
    scores[[*seen, *excluded]] = 0
    candidates = np.argsort(-scores, kind="stable")[: k * 10]
    candidates = candidates[scores[candidates] > 0]
    from_history = (1 - weight) * content[candidates] >= weight * collaborative[candidates]
    sources = np.where(from_history, influence[:, candidates].argmax(axis=0), -1)
    return [
        (int(candidates[i]), float(scores[candidates[i]]), int(seen[sources[i]]) if sources[i] >= 0 else None)
        for i in diversify(scores[candidates], sources, k)
    ]


def diversify(scores, sources, k):
    remaining = scores.astype(np.float64)
    chosen = []
    for _ in range(min(k, len(scores))):
        best = int(remaining.argmax())
        chosen.append(best)
        remaining[best] = -1
        if sources[best] >= 0:
            remaining[(sources == sources[best]) & (remaining > 0)] *= REPEATED_SOURCE_FACTOR
    return chosen


def recommend_all(spark, ids, matrix, users, owned, k):
    weight = collaborative_weight(len(users))
    factors = collaborative_factors(spark, users, len(ids)) if weight > 0 else None
    shared = spark.sparkContext.broadcast((ids, matrix, users, owned, factors))

    def compute(names):
        ids, matrix, users, owned, factors = shared.value
        for name in names:
            personal = (factors[0][name], factors[1]) if factors else (None, None)
            results = recommend(users[name], matrix, k, owned.get(name, ()), *personal, weight)
            for rank, (item, score, because) in enumerate(results, start=1):
                yield name, rank, ids[item], score, None if because is None else ids[because]

    schema = "user_id string, rank int, profile_id string, score double, because_profile_id string"
    return spark.createDataFrame(spark.sparkContext.parallelize(sorted(users)).mapPartitions(compute), schema)


def run_personalization(k=12):
    spark = create_session("personal-recommendations")
    params = {
        "method": "tf-idf content + implicit ALS", "k": k, "bookmark_weight": BOOKMARK_WEIGHT,
        "half_life_days": HALF_LIFE_DAYS, "max_collaborative_weight": MAX_COLLABORATIVE_WEIGHT, "min_users": MIN_USERS,
        "repeated_source_factor": REPEATED_SOURCE_FACTOR,
    }
    try:
        with ml_run("personalization", params) as (run_id, metrics):
            vectors, _ = tfidf_vectors(read_query(spark, PROFILES_QUERY).cache())
            ids, matrix = profile_matrix(vectors)
            positions = {profile: position for position, profile in enumerate(ids)}
            users = group_by_user(read_query(spark, INTERACTIONS_QUERY).collect(), positions)
            owned = defaultdict(list)
            for user, profile in read_query(spark, OWNERS_QUERY).collect():
                if profile in positions:
                    owned[user].append(positions[profile])

            results = recommend_all(spark, ids, matrix, users, dict(owned), k).cache()
            append_table(results.withColumn("run_id", F.lit(run_id)), "personal_recommendations")
            metrics.update(
                users=len(users),
                interactions=sum(map(len, users.values())),
                recommendations=results.count(),
                collaborative_weight=round(collaborative_weight(len(users)), 3),
            )
        return metrics
    finally:
        spark.stop()
