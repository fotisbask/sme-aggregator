import pytest

np = pytest.importorskip("numpy")

from pipeline.ml.ann import (
    CompressedRegionIndex,
    ExactSearch,
    HashIndex,
    Hyperplanes,
    ProductQuantizer,
    RegionIndex,
    RegionRanker,
    best,
)
from pipeline.ml.synthetic import DIMENSIONS, ProfileSampler

K = 10


@pytest.fixture(scope="module")
def data():
    sampler = ProfileSampler(fit_size=5000)
    vectors = sampler.embed(20_000, np.random.default_rng(1))
    queries = sampler.embed(40, np.random.default_rng(2))
    exact = ExactSearch(vectors)
    return vectors, queries, [exact.search(query, K)[0] for query in queries]


def recall(search, queries, truth):
    return np.mean([len(set(search(q)[0]) & set(real)) / K for q, real in zip(queries, truth)])


def test_best_returns_highest_scores_in_order():
    ids = np.array([10, 11, 12, 13])
    assert best(ids, np.array([0.1, 0.9, 0.5, 0.7]), 2).tolist() == [11, 13]
    assert best(ids[:0], np.array([]), 5).tolist() == []


def test_vectors_are_unit_length_and_have_structure(data):
    vectors, queries, truth = data
    assert vectors.shape == (20_000, DIMENSIONS)
    assert np.allclose(np.linalg.norm(vectors, axis=1), 1, atol=1e-4)
    neighbours = np.median([vectors[real[-1]] @ q for q, real in zip(queries, truth)])
    assert neighbours > np.median(vectors[:500] @ queries.T) + 0.4


def test_generation_is_reproducible():
    sampler = ProfileSampler(fit_size=5000)
    first, second = (sampler.embed(10, np.random.default_rng(3)) for _ in range(2))
    assert np.array_equal(first, second)


@pytest.mark.parametrize("learned", [False, True])
def test_hash_index_finds_most_neighbours_with_few_candidates(data, learned):
    vectors, queries, truth = data
    planes = Hyperplanes.learned(vectors, 8, 10, seed=1) if learned else Hyperplanes.random(8, 10, DIMENSIONS, seed=1)
    index = HashIndex(vectors, planes, planes.codes(vectors))
    assert recall(lambda q: index.search(q, K, tables=8, probes=4), queries, truth) > 0.85
    assert np.mean([index.search(q, K, tables=8, probes=4)[1] for q in queries]) < len(vectors) / 4


def test_query_code_matches_stored_code(data):
    vectors, _, _ = data
    planes = Hyperplanes.learned(vectors, 3, 10, seed=1)
    codes = planes.codes(vectors[:50])
    index = HashIndex(vectors[:50], planes, codes)
    for row in range(50):
        assert [index.buckets(table, vectors[row], 0) for table in range(3)] == [[code] for code in codes[row]]


def test_more_tables_never_lower_recall(data):
    vectors, queries, truth = data
    planes = Hyperplanes.random(8, 12, DIMENSIONS, seed=1)
    index = HashIndex(vectors, planes, planes.codes(vectors))
    few, many = (recall(lambda q: index.search(q, K, tables, 2), queries, truth) for tables in (2, 8))
    assert many >= few


def test_searching_every_region_is_exact(data):
    vectors, queries, truth = data
    centers = vectors[:32]
    index = RegionIndex(vectors, (vectors @ centers.T).argmax(axis=1), RegionRanker.nearest_center(centers))
    assert recall(lambda q: index.search(q, K, probes=32), queries, truth) == 1.0
    ids, compared = index.search(queries[0], K, probes=2)
    assert compared < len(vectors) and len(ids) == K


def test_trained_ranker_finds_at_least_as_much_as_nearest_center(data):
    vectors, queries, truth = data
    centers = vectors[:64]
    regions = (vectors @ centers.T).argmax(axis=1)
    index = RegionIndex(vectors, regions, RegionRanker.nearest_center(centers))
    before = recall(lambda q: index.search(q, K, probes=2), queries, truth)
    sample = vectors[:4000]
    neighbours = np.stack([index.search(vector, K + 1, probes=64)[0][1:] for vector in sample])
    index.ranker = RegionRanker.trained(centers, sample, regions[neighbours], seed=1)
    assert recall(lambda q: index.search(q, K, probes=2), queries, truth) > before


@pytest.fixture(scope="module")
def compressed(data):
    vectors, _, _ = data
    centers = vectors[:32]
    regions = (vectors @ centers.T).argmax(axis=1)
    residuals = vectors - centers[regions]
    quantizer = ProductQuantizer.trained(residuals[:5000], 16, seed=1)
    ranker = RegionRanker.nearest_center(centers)
    return CompressedRegionIndex(regions, ranker, quantizer, quantizer.encode(residuals), vectors)


def test_reranking_recovers_what_compression_loses(data, compressed):
    _, queries, truth = data
    without, some, many = (
        recall(lambda q: compressed.search(q, K, 32, rerank), queries, truth) for rerank in (0, 100, 20_000)
    )
    assert without < some <= many == 1.0


def test_compressed_scores_are_close_to_the_real_ones(data, compressed):
    vectors, queries, _ = data
    regions, quantizer, ranker = np.empty(len(vectors), int), compressed.quantizer, compressed.ranker
    regions[compressed.order] = np.repeat(np.arange(32), np.diff(compressed.offsets))
    codes = quantizer.encode(vectors[:200] - ranker.weights[regions[:200]])
    table = quantizer.table(queries[0])
    estimated = ranker.weights[regions[:200]] @ queries[0] + table[np.arange(16), codes].sum(axis=1)
    assert np.corrcoef(estimated, vectors[:200] @ queries[0])[0, 1] > 0.9


def test_compressed_index_needs_much_less_memory(data, compressed):
    assert compressed.codes.nbytes * 16 == data[0].nbytes
    assert compressed.memory() < ExactSearch(data[0]).memory() / 5
