import numpy as np
from pyspark.sql import functions as F

from .features import PROFILES_QUERY, tfidf_vectors
from .runs import ml_run
from .spark import append_table, create_session, read_query


def top_similar(spark, vectors, k):
    rows = vectors.select("id", "features").collect()
    ids = [row.id for row in rows]
    matrix = np.array([row.features.toArray() for row in rows], dtype=np.float32)
    shared = spark.sparkContext.broadcast((ids, matrix))

    def compare(positions):
        ids, matrix = shared.value
        for position in positions:
            scores = matrix @ matrix[position]
            scores[position] = -1.0
            best = np.argsort(-scores, kind="stable")[:k]
            for rank, other in enumerate(best, start=1):
                if scores[other] <= 0:
                    break
                yield ids[position], rank, ids[other], float(scores[other])

    return (
        spark.sparkContext.parallelize(range(len(ids)))
        .mapPartitions(compare)
        .toDF("profile_id string, rank int, similar_profile_id string, score double")
    )


def sector_agreement(similar, profiles):
    sectors = profiles.where("sector IS NOT NULL").select("id", "sector")
    left = sectors.select(F.col("id").alias("profile_id"), F.col("sector").alias("sector"))
    right = sectors.select(F.col("id").alias("similar_profile_id"), F.col("sector").alias("other"))
    pairs = similar.join(left, "profile_id").join(right, "similar_profile_id")
    agreement = pairs.agg(F.avg((F.col("sector") == F.col("other")).cast("double"))).first()[0]

    counts = [row["count"] for row in sectors.groupBy("sector").count().collect()]
    total = sum(counts)
    baseline = sum(c * (c - 1) for c in counts) / (total * (total - 1)) if total > 1 else 0.0
    return agreement or 0.0, baseline


def run_similarity(k=10):
    spark = create_session("similar-profiles")
    try:
        with ml_run("similarity", {"method": "tf-idf + cosine", "k": k}) as (run_id, metrics):
            profiles = read_query(spark, PROFILES_QUERY).cache()
            vectors, vocabulary = tfidf_vectors(profiles)
            similar = top_similar(spark, vectors, k).cache()
            append_table(similar.withColumn("run_id", F.lit(run_id)), "similar_profiles")

            agreement, baseline = sector_agreement(similar, profiles)
            metrics.update(
                profiles=profiles.count(),
                vocabulary=len(vocabulary),
                pairs=similar.count(),
                sector_agreement=round(agreement, 4),
                random_baseline=round(baseline, 4),
            )
        return metrics
    finally:
        spark.stop()
