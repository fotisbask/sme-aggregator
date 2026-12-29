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


class ExactSearch:
    def __init__(self, vectors):
        self.vectors = vectors
        self.ids = np.arange(len(vectors))

    def search(self, query, k):
        return best(self.ids, self.vectors @ query, k), len(self.ids)


class Hyperplanes:
    def __init__(self, normals, offsets):
        self.normals = normals
        self.offsets = offsets
        self.powers = 1 << np.arange(normals.shape[1])

    @classmethod
    def random(cls, tables, bits, dimensions, seed):
        normals = np.random.default_rng(seed).standard_normal((tables, bits, dimensions)).astype(np.float32)
        return cls(normals, np.zeros((tables, bits), np.float32))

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


class RegionIndex:
    def __init__(self, vectors, regions, ranker):
        self.ranker = ranker
        self.regions = regions
        self.order, self.offsets = group_by_value(regions, len(ranker.bias))
        self.vectors = vectors[self.order]

    def search(self, query, k, probes):
        slices = [slice(self.offsets[r], self.offsets[r + 1]) for r in self.ranker.top(query, probes)]
        ids = np.concatenate([self.order[part] for part in slices])
        scores = np.concatenate([self.vectors[part] @ query for part in slices])
        return best(ids, scores, k), len(ids)
