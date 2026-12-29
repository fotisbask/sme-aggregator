from collections import Counter

from pyspark.ml.clustering import KMeans
from pyspark.ml.evaluation import ClusteringEvaluator
from pyspark.sql import functions as F

from .features import PROFILES_QUERY, SECTOR_PREFIX, tfidf_vectors
from .runs import ml_run
from .spark import append_table, create_session, read_query

CLUSTER_COUNTS = (8, 10, 12, 14, 16, 18, 20)
SEEDS = (1, 2, 3)
TOLERANCE = 0.9


def with_content(vectors):
    has_terms = F.udf(lambda features: bool(features.numNonzeros()), "boolean", useArrow=False)
    return vectors.where(has_terms("features"))


def fit_best(vectors, k, seeds=SEEDS):
    evaluator = ClusteringEvaluator(distanceMeasure="cosine")
    models = []
    for seed in seeds:
        model = KMeans(k=k, seed=seed, distanceMeasure="cosine", maxIter=40).fit(vectors)
        models.append((evaluator.evaluate(model.transform(vectors)), model))
    return max(models, key=lambda scored: scored[0])


def choose_k(scores, tolerance=TOLERANCE):
    threshold = max(scores.values()) * tolerance
    return min(k for k, score in scores.items() if score >= threshold)


def describe_clusters(model, vocabulary, members, terms=6):
    sectors = {}
    for row in members.select("prediction", "sector").collect():
        sectors.setdefault(row.prediction, Counter())[row.sector or "Other"] += 1

    by_size = sorted(sectors, key=lambda cluster: (-sectors[cluster].total(), cluster))
    centers = model.clusterCenters()
    described = []
    for cluster_id, original in enumerate(by_size):
        order = (-centers[original]).argsort()
        words = [vocabulary[i] for i in order if centers[original][i] > 0]
        top = [word.replace("_", " ") for word in words if not word.startswith(SECTOR_PREFIX)][:terms]
        main_sector, _ = sectors[original].most_common(1)[0]
        described.append((original, cluster_id, main_sector, top))
    return described


def label_clusters(described):
    shared = Counter(sector for _, _, sector, _ in described)
    return [
        (original, cluster_id, f"{sector}: {top[0]}" if shared[sector] > 1 and top else sector, top)
        for original, cluster_id, sector, top in described
    ]


def sector_purity(members):
    counts = members.groupBy("prediction", "sector").count()
    largest = counts.groupBy("prediction").agg(F.max("count").alias("largest")).agg(F.sum("largest")).first()[0]
    return largest / members.count()


def run_clustering(cluster_counts=CLUSTER_COUNTS):
    spark = create_session("profile-clusters")
    params = {"method": "tf-idf + k-means (cosine)", "k_tested": list(cluster_counts), "tolerance": TOLERANCE}
    try:
        with ml_run("clustering", params) as (run_id, metrics):
            profiles = read_query(spark, PROFILES_QUERY).cache()
            vectors, vocabulary = tfidf_vectors(profiles, include_sector=True)
            vectors = with_content(vectors.select("id", "sector", "features")).cache()

            fitted = {k: fit_best(vectors, k) for k in cluster_counts}
            scores = {k: score for k, (score, _) in fitted.items()}
            k = choose_k(scores)
            _, model = fitted[k]
            members = model.transform(vectors).cache()

            clusters = label_clusters(describe_clusters(model, vocabulary, members))
            rows = [(run_id, cluster_id, label, top) for _, cluster_id, label, top in clusters]
            append_table(
                spark.createDataFrame(rows, "run_id long, cluster_id int, label string, top_terms array<string>"),
                "clusters",
            )
            ids = spark.createDataFrame([(o, c) for o, c, _, _ in clusters], "prediction int, cluster_id int")
            append_table(
                members.join(F.broadcast(ids), "prediction").select(
                    F.lit(run_id).alias("run_id"), F.col("id").alias("profile_id"), "cluster_id"
                ),
                "cluster_assignments",
            )
            metrics.update(
                profiles=members.count(),
                without_content=profiles.count() - members.count(),
                k=k,
                silhouette=round(scores[k], 4),
                sector_purity=round(sector_purity(members), 4),
                silhouette_by_k={str(count): round(score, 4) for count, score in scores.items()},
            )
        return metrics
    finally:
        spark.stop()
