import os
import tempfile
import time
from pathlib import Path

import numpy as np
from pyspark.ml.clustering import KMeans
from pyspark.ml.feature import BucketedRandomProjectionLSH
from pyspark.ml.linalg import Vectors

from .ann import (
    CompressedRegionIndex,
    ExactSearch,
    HashIndex,
    Hyperplanes,
    ProductQuantizer,
    RegionIndex,
    RegionRanker,
)
from .runs import ml_run
from .spark import create_session
from .synthetic import DIMENSIONS, ProfileSampler, normalize

TABLES = 16
BITS = 16
REGIONS = 1024
HASH_SETTINGS = [(4, 4), (8, 4), (8, 8), (16, 8), (16, 12)]
REGION_SETTINGS = [1, 2, 4, 8, 16, 32]
COMPRESSED_SETTINGS = {16: [(8, 0), (16, 200), (16, 1000)], 32: [(8, 0), (8, 100), (16, 200)]}
PARTITION_SIZE = 50_000
TRAINING_QUERIES = 40_000


def generate_vectors(spark, sampler, size, folder, seed):
    shared = spark.sparkContext.broadcast(sampler)
    partitions = max(1, -(-size // PARTITION_SIZE))

    def write(part):
        count = min(PARTITION_SIZE, size - part * PARTITION_SIZE)
        np.save(folder / f"vectors-{part}.npy", shared.value.embed(count, np.random.default_rng([seed, part])))
        return count

    spark.sparkContext.parallelize(range(partitions), partitions).map(write).sum()
    return partitions


def for_each_part(spark, partitions, folder, name, compute):
    def write(part):
        np.save(folder / f"{name}-{part}.npy", compute(np.load(folder / f"vectors-{part}.npy")))
        return 1

    spark.sparkContext.parallelize(range(partitions), partitions).map(write).sum()
    return load_parts(partitions, folder, name)


def load_parts(partitions, folder, name):
    return np.concatenate([np.load(folder / f"{name}-{part}.npy") for part in range(partitions)])


def vector_frame(spark, vectors):
    rows = ((i, Vectors.dense(vector.tolist())) for i, vector in enumerate(vectors))
    return spark.createDataFrame(rows, ["id", "features"])


def learn_regions(spark, sample, regions, seed):
    model = KMeans(k=regions, seed=seed, distanceMeasure="cosine", maxIter=15).fit(vector_frame(spark, sample).cache())
    return normalize(np.array(model.clusterCenters(), np.float32))


def compress(spark, partitions, folder, sample, index, parts, seed, full_vectors):
    centers = index.ranker.weights
    residuals = sample - centers[(sample @ centers.T).argmax(axis=1)]
    quantizer = ProductQuantizer.trained(residuals, parts, seed)
    shared = spark.sparkContext.broadcast((centers, quantizer))

    def encode(vectors):
        centers, quantizer = shared.value
        return quantizer.encode(vectors - centers[(vectors @ centers.T).argmax(axis=1)])

    codes = for_each_part(spark, partitions, folder, "pq", encode)
    return CompressedRegionIndex(index.regions, index.ranker, quantizer, codes, full_vectors)


def train_ranker(index, sample, k, seed):
    neighbours = np.stack([index.search(vector, k + 1, probes=16)[0][1:] for vector in sample])
    return RegionRanker.trained(index.ranker.weights, sample, index.regions[neighbours], seed)


def spark_lsh_seconds(spark, vectors, queries):
    frame = vector_frame(spark, vectors).cache()
    lsh = BucketedRandomProjectionLSH(inputCol="features", outputCol="hashes", bucketLength=0.5, numHashTables=4, seed=1)
    model = lsh.fit(frame)
    frame.count()
    seconds = []
    for query in queries:
        start = time.perf_counter()
        model.approxNearestNeighbors(frame, Vectors.dense(query.tolist()), 10).collect()
        seconds.append(time.perf_counter() - start)
    return float(np.median(seconds))


def measure(search, queries, truth=None):
    for query in queries[:20]:
        search(query)
    milliseconds, results, candidates = [], [], []
    for query in queries:
        start = time.perf_counter()
        ids, compared = search(query)
        milliseconds.append((time.perf_counter() - start) * 1000)
        results.append(ids)
        candidates.append(compared)
    summary = {
        "ms": round(float(np.median(milliseconds)), 3),
        "p95_ms": round(float(np.percentile(milliseconds, 95)), 3),
        "candidates": round(float(np.mean(candidates))),
    }
    if truth is not None:
        summary["recall"] = round(recall_at_k(results, truth), 4)
    return summary, results


def recall_at_k(results, truth):
    return float(np.mean([len(np.intersect1d(found, real)) / len(real) for found, real in zip(results, truth)]))


def run_benchmark(size=1_200_000, query_count=500, k=10, seed=11):
    spark = create_session("ann-benchmark")
    params = {
        "size": size, "queries": query_count, "k": k, "dimensions": DIMENSIONS, "seed": seed,
        "bits": BITS, "regions": REGIONS, "cpu_count": os.cpu_count(),
    }
    try:
        with tempfile.TemporaryDirectory() as temporary, ml_run("benchmark", params) as (_, metrics):
            folder = Path(temporary)
            build = {}

            def timed(name, action):
                start = time.perf_counter()
                result = action()
                build[name] = round(time.perf_counter() - start, 1)
                print(f"  {name}: {build[name]}s", flush=True)
                return result

            sampler = ProfileSampler()
            partitions = timed("generate", lambda: generate_vectors(spark, sampler, size, folder, seed))
            vectors = load_parts(partitions, folder, "vectors")
            rng = np.random.default_rng([seed, partitions + 1])
            queries = sampler.embed(query_count, rng)
            sample = vectors[rng.choice(size, min(60_000, size), replace=False)]

            exact_index = ExactSearch(vectors)
            exact, truth = measure(lambda query: exact_index.search(query, k), queries)
            exact["memory_mb"] = exact_index.memory()
            methods = []

            def add(method, settings, memory, search):
                result, _ = measure(search, queries, truth)
                result["speedup"] = round(exact["ms"] / result["ms"], 1)
                methods.append({"method": method, "settings": settings, "memory_mb": memory, **result})

            def hash_index(planes):
                shared = spark.sparkContext.broadcast(planes)
                codes = for_each_part(spark, partitions, folder, "codes", lambda part: shared.value.codes(part))
                return HashIndex(vectors, planes, codes)

            planes = {
                "lsh": lambda: Hyperplanes.random(TABLES, BITS, DIMENSIONS, seed),
                "learned_hashing": lambda: Hyperplanes.learned(sample, TABLES, BITS, seed),
            }
            for method, create in planes.items():
                index = timed(method, lambda: hash_index(create()))
                for tables, probes in HASH_SETTINGS:
                    buckets = len(index.buckets(0, queries[0], probes))
                    add(method, {"tables": tables, "buckets": buckets}, index.memory(tables),
                        lambda q: index.search(q, k, tables, probes))
                del index

            def region_index():
                centers = learn_regions(spark, sample, REGIONS, seed)
                shared = spark.sparkContext.broadcast(centers)
                regions = for_each_part(
                    spark, partitions, folder, "regions", lambda part: (part @ shared.value.T).argmax(axis=1)
                )
                return RegionIndex(vectors, regions, RegionRanker.nearest_center(centers))

            index = timed("regions", region_index)
            for probes in REGION_SETTINGS:
                add("regions", {"probes": probes}, index.memory(), lambda q: index.search(q, k, probes))

            np.save(folder / "full.npy", vectors)
            full_vectors = np.load(folder / "full.npy", mmap_mode="r")
            for parts, settings in COMPRESSED_SETTINGS.items():
                compressed = timed(
                    f"ivf_pq_{parts}",
                    lambda: compress(spark, partitions, folder, sample, index, parts, seed, full_vectors),
                )
                for probes, rerank in settings:
                    add("ivf_pq", {"parts": parts, "probes": probes, "rerank": rerank}, compressed.memory(),
                        lambda q: compressed.search(q, k, probes, rerank))
                del compressed

            index.ranker = timed("learned_regions", lambda: train_ranker(index, sample[:TRAINING_QUERIES], k, seed))
            for probes in REGION_SETTINGS:
                add("learned_regions", {"probes": probes}, index.memory(), lambda q: index.search(q, k, probes))
            del index

            builtin_size = min(100_000, size)
            seconds = spark_lsh_seconds(spark, vectors[:builtin_size], queries[:5])
            metrics.update(
                exact=exact,
                methods=methods,
                build_seconds=build,
                spark_builtin={"size": builtin_size, "ms": round(seconds * 1000)},
            )
        return metrics
    finally:
        spark.stop()
