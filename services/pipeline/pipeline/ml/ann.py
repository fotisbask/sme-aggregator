import numpy as np


def best(ids, scores, k):
    k = min(k, len(scores))
    if k == 0:
        return ids[:0]
    top = np.argpartition(-scores, k - 1)[:k]
    return ids[top[np.argsort(-scores[top])]]


def group_by_value(values, groups):
    order = np.argsort(values, kind="stable").astype(np.int32)
    offsets = np.concatenate([[0], np.bincount(values, minlength=groups).cumsum()])
    return order, offsets


def megabytes(*arrays):
    return round(sum(array.nbytes for array in arrays) / 1e6, 1)


# Συγκρίνει με όλα τα προφίλ. Αργό (~32 ms) αλλά δεν χάνει ποτέ τίποτα,
# οπότε με αυτό ελέγχουμε πόσα σωστά βρήκαν οι υπόλοιποι.
class ExactSearch:
    def __init__(self, vectors):
        self.vectors = vectors
        self.ids = np.arange(len(vectors))

    def memory(self):
        return megabytes(self.vectors)

    def search(self, query, k):
        return best(self.ids, self.vectors @ query, k), len(self.ids)


class Hyperplanes:
    def __init__(self, normals, offsets):
        self.normals = normals
        self.offsets = offsets
        self.powers = 1 << np.arange(normals.shape[1])

    # Απλό LSH: τυχαίες τομές, χωρίς εκπαίδευση, άρα στήνεται πιο γρήγορα από όλα (~4 s).
    # Βρήκε το 96,6% σε ~2 ms. Για καλύτερο ποσοστό θέλει πολλούς πίνακες και αργεί.
    @classmethod
    def random(cls, tables, bits, dimensions, seed):
        normals = np.random.default_rng(seed).standard_normal((tables, bits, dimensions)).astype(np.float32)
        return cls(normals, np.zeros((tables, bits), np.float32))

    # LSH με μάθηση: οι τομές βγαίνουν από τα δεδομένα (PCA + ITQ).
    # Ίδιο περίπου ποσοστό με το απλό, αλλά κοιτάει λιγότερα προφίλ. Στο 98,7% ήταν ~1,3 φορές πιο γρήγορο.
    @classmethod
    def learned(cls, sample, tables, bits, seed, iterations=30):
        rng = np.random.default_rng(seed)
        mean = sample.mean(axis=0)
        centered = sample - mean
        _, components = np.linalg.eigh(centered.T @ centered)
        normals = []
        for table in range(tables):
            basis = components[:, ::-1] if table == 0 else np.linalg.qr(rng.standard_normal(components.shape))[0]
            basis = basis[:, :bits]
            points = centered[rng.choice(len(centered), min(20_000, len(centered)), replace=False)] @ basis
            rotation = np.linalg.qr(rng.standard_normal((bits, bits)))[0]
            for _ in range(iterations):
                codes = np.where(points @ rotation > 0, 1, -1)
                left, _, right = np.linalg.svd(codes.T @ points)
                rotation = right.T @ left.T
            normals.append((basis @ rotation).T)
        normals = np.array(normals, np.float32)
        return cls(normals, normals @ mean.astype(np.float32))

    def codes(self, vectors):
        columns = [
            (vectors @ normals.T > offsets) @ self.powers for normals, offsets in zip(self.normals, self.offsets)
        ]
        return np.stack(columns, axis=1).astype(np.int32)


class HashIndex:
    def __init__(self, vectors, planes, codes):
        self.vectors = vectors
        self.planes = planes
        self.tables = [group_by_value(column, 1 << len(planes.powers)) for column in codes.T]

    def buckets(self, table, query, probes):
        margins = self.planes.normals[table] @ query - self.planes.offsets[table]
        powers = self.planes.powers
        code = int(powers[margins > 0].sum())
        nearest = powers[np.argsort(np.abs(margins))[:probes]].tolist()
        pairs = nearest[: min(probes // 2, 5)]
        flips = [0, *nearest, *(pairs[i] | pairs[j] for i in range(len(pairs)) for j in range(i))]
        return [code ^ flip for flip in flips]

    def memory(self, tables):
        return megabytes(self.vectors, *(array for table in self.tables[:tables] for array in table))

    def search(self, query, k, tables, probes):
        found = []
        for table in range(tables):
            order, offsets = self.tables[table]
            found += [order[offsets[b] : offsets[b + 1]] for b in self.buckets(table, query, probes)]
        ids = np.unique(np.concatenate(found))
        return best(ids, self.vectors[ids] @ query, k), len(ids)


class RegionRanker:
    def __init__(self, weights, bias):
        self.weights = weights
        self.bias = bias

    @classmethod
    def nearest_center(cls, centers):
        return cls(centers, np.zeros(len(centers), np.float32))

    # Μαθαίνει σε ποιες περιοχές είναι συνήθως οι γείτονες.
    # Βοήθησε όταν ανοίγουμε λίγες περιοχές (96,9% -> 97,9% στις 4), μετά σχεδόν καμία διαφορά.
    @classmethod
    def trained(cls, centers, queries, neighbour_regions, seed, epochs=12, batch=512, rate=0.02):
        rng = np.random.default_rng(seed)
        parameters = [centers * 20, np.zeros(len(centers), np.float32)]
        averages = [np.zeros_like(value) for value in parameters]
        squares = [np.zeros_like(value) for value in parameters]
        step = 0
        total = epochs * -(-len(queries) // batch)
        for _ in range(epochs):
            order = rng.permutation(len(queries))
            for start in range(0, len(order), batch):
                step += 1
                rows = order[start : start + batch]
                points, regions = queries[rows], neighbour_regions[rows]
                scores = points @ parameters[0].T + parameters[1]
                errors = np.exp(scores - scores.max(axis=1, keepdims=True))
                errors /= errors.sum(axis=1, keepdims=True)
                np.subtract.at(errors, (np.arange(len(rows))[:, None], regions), 1 / regions.shape[1])
                errors /= len(rows)
                for i, gradient in enumerate((errors.T @ points, errors.sum(axis=0))):
                    averages[i] = 0.9 * averages[i] + 0.1 * gradient
                    squares[i] = 0.999 * squares[i] + 0.001 * gradient**2
                    size = rate * (1 - step / (total + 1)) * np.sqrt(1 - 0.999**step) / (1 - 0.9**step)
                    parameters[i] = parameters[i] - size * averages[i] / (np.sqrt(squares[i]) + 1e-8)
        return cls(*(value.astype(np.float32) for value in parameters))

    def top(self, query, count):
        return np.argpartition(-(self.weights @ query + self.bias), count - 1)[:count]


# Περιοχές από k-means, ψάχνουμε μόνο στις πιο κοντινές.
# Ο καλύτερος συνολικά: 99,4% σε ~0,35 ms, περίπου 85 φορές πιο γρήγορα από το να τα δούμε όλα.
class RegionIndex:
    def __init__(self, vectors, regions, ranker):
        self.ranker = ranker
        self.regions = regions
        self.order, self.offsets = group_by_value(regions, len(ranker.bias))
        self.vectors = vectors[self.order]

    def memory(self):
        return megabytes(self.vectors, self.order, self.offsets, self.ranker.weights)

    def search(self, query, k, probes):
        slices = [slice(self.offsets[r], self.offsets[r + 1]) for r in self.ranker.top(query, probes)]
        ids = np.concatenate([self.order[part] for part in slices])
        scores = np.concatenate([self.vectors[part] @ query for part in slices])
        return best(ids, scores, k), len(ids)


# PQ: κόβει το διάνυσμα σε κομμάτια και κρατάει για το καθένα μόνο τον αριθμό του πιο κοντινού από 256 πρότυπα.
class ProductQuantizer:
    def __init__(self, codebooks):
        self.codebooks = codebooks

    @classmethod
    def trained(cls, sample, parts, seed, codes=256, iterations=15):
        rng = np.random.default_rng(seed)
        return cls(np.stack([_kmeans(block, codes, iterations, rng) for block in np.split(sample, parts, axis=1)]))

    def encode(self, vectors):
        blocks = np.split(vectors, len(self.codebooks), axis=1)
        return np.stack([_nearest(block, book) for block, book in zip(blocks, self.codebooks)], axis=1).astype(np.uint8)

    def table(self, query):
        return np.einsum("mcd,md->mc", self.codebooks, query.reshape(len(self.codebooks), -1))


def _nearest(points, centers):
    return (points @ centers.T - (centers**2).sum(axis=1) / 2).argmax(axis=1)


def _kmeans(points, count, iterations, rng):
    centers = points[rng.choice(len(points), count, replace=False)].copy()
    for _ in range(iterations):
        order, offsets = group_by_value(_nearest(points, centers), count)
        filled = np.flatnonzero(np.diff(offsets))
        centers[filled] = np.add.reduceat(points[order], offsets[filled]) / np.diff(offsets)[filled, None]
    return centers


# IVF-PQ: ίδιες περιοχές, αλλά στη μνήμη μένουν μόνο οι κωδικοί του PQ.
# Θέλει 24 MB αντί για 307 και βρίσκει το 98%. Χωρίς επανέλεγχο με τα
# κανονικά διανύσματα πέφτει στο 39%.
class CompressedRegionIndex:
    def __init__(self, regions, ranker, quantizer, codes, full_vectors):
        self.ranker = ranker
        self.quantizer = quantizer
        self.order, self.offsets = group_by_value(regions, len(ranker.bias))
        self.codes = np.asfortranarray(codes[self.order])
        self.full_vectors = full_vectors

    def memory(self):
        return megabytes(self.codes, self.order, self.offsets, self.ranker.weights, self.quantizer.codebooks)

    def search(self, query, k, probes, rerank):
        regions = self.ranker.top(query, probes)
        slices = [slice(self.offsets[r], self.offsets[r + 1]) for r in regions]
        ids = np.concatenate([self.order[part] for part in slices])
        sizes = [part.stop - part.start for part in slices]
        scores = np.repeat(self.ranker.weights[regions] @ query, sizes)
        for column, products in enumerate(self.quantizer.table(query)):
            scores += products[np.concatenate([self.codes[part, column] for part in slices])]
        if rerank == 0:
            return best(ids, scores, k), len(ids)
        likely = np.sort(best(ids, scores, rerank))
        return best(likely, self.full_vectors[likely] @ query, k), len(ids)
