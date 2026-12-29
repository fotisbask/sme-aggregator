import numpy as np

VOCABULARY = 3000
TOPICS = 240
WORDS_PER_TOPIC = 60
WORDS_PER_PROFILE = 36
DIMENSIONS = 64
CHUNK = 5000
DENSE_ROWS = 500


class ProfileSampler:
    def __init__(self, seed=7, fit_size=20_000):
        rng = np.random.default_rng(seed)
        frequency = 1 / np.arange(1, VOCABULARY + 1) ** 1.05
        self.common = rng.permutation(frequency / frequency.sum()).cumsum()
        self.topics = np.zeros((TOPICS, VOCABULARY))
        for topic in self.topics:
            words = rng.choice(VOCABULARY, WORDS_PER_TOPIC, replace=False)
            topic[words] = rng.dirichlet(np.full(WORDS_PER_TOPIC, 0.4))
        self.topics = self.topics.cumsum(axis=1)
        self._fit_embedding(fit_size, rng)

    def words(self, count, rng):
        shape = (count, WORDS_PER_PROFILE)
        first, second = rng.integers(TOPICS, size=(2, count))
        focus = rng.uniform(0.55, 1, size=(count, 1))
        choice, position = rng.random(shape), rng.random(shape)
        words = np.searchsorted(self.common, rng.random(shape))
        for owner, picked in ((first, choice < 0.7 * focus), (second, (choice >= 0.7 * focus) & (choice < 0.7))):
            for topic in np.unique(owner):
                rows = np.flatnonzero(owner == topic)
                block, mask = words[rows], picked[rows]
                block[mask] = np.searchsorted(self.topics[topic], position[rows][mask])
                words[rows] = block
        return words.clip(0, VOCABULARY - 1)

    def embed(self, count, rng):
        blocks = []
        for start in range(0, count, CHUNK):
            words = self.words(min(CHUNK, count - start), rng)
            for part in range(0, len(words), DENSE_ROWS):
                weighted = self._counts(words[part : part + DENSE_ROWS]) * self.idf
                blocks.append(normalize(weighted @ self.projection))
        return np.concatenate(blocks)

    def _fit_embedding(self, size, rng):
        gram = np.zeros((VOCABULARY, VOCABULARY), np.float32)
        blocks = [self._counts(self.words(CHUNK, rng)) for _ in range(0, size, CHUNK)]
        documents = sum((block > 0).sum(axis=0) for block in blocks)
        total = sum(len(block) for block in blocks)
        self.idf = np.log((total + 1) / (documents + 1)).astype(np.float32)
        for block in blocks:
            weighted = normalize(block * self.idf)
            gram += weighted.T @ weighted
        _, vectors = np.linalg.eigh(gram)
        self.projection = vectors[:, ::-1][:, :DIMENSIONS].astype(np.float32)

    @staticmethod
    def _counts(words):
        flat = np.arange(len(words))[:, None] * VOCABULARY + words
        counts = np.bincount(flat.ravel(), minlength=len(words) * VOCABULARY)
        return counts.reshape(len(words), VOCABULARY).astype(np.float32)


def normalize(rows):
    return rows / np.maximum(np.linalg.norm(rows, axis=1, keepdims=True), 1e-12)
