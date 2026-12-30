import json
import re
from pathlib import Path

import numpy as np
import psycopg
from psycopg.rows import dict_row

from ..config import DATABASE_URL
from .embeddings import Encoder
from .search_index import need_text, offer_text

QUERIES = Path(__file__).resolve().parents[2] / "evaluation" / "search_queries.jsonl"
SEMANTIC_WEIGHT = 0.7
UNKNOWN_TERM_IDF = 7.0

PROFILES = """
SELECT p.id::text AS id, p.type::text AS type, p.description, p.sector,
       p.services, p.skills_offered, p.skills_needed
FROM profiles p JOIN sources s ON s.id = p.source_id
WHERE p.is_active AND s.key <> 'portal'
ORDER BY s.key, p.external_id
"""


def load_queries():
    return [json.loads(line) for line in QUERIES.read_text(encoding="utf-8").splitlines()]


def lexical_scores(query, idf, postings, positions):
    terms = [term for term in re.split(r"[\W_]+", query.lower()) if len(term) >= 2]
    scores = np.zeros(len(positions))
    for term in terms:
        for profile, weight in postings.get(term, ()):
            if profile in positions:
                scores[positions[profile]] += weight * idf[term]
    return scores / (np.sqrt(sum(idf.get(term, UNKNOWN_TERM_IDF) ** 2 for term in terms)) or 1)


def spread(scores):
    low, high = scores.min(), scores.max()
    return (scores - low) / (high - low) if high > low else np.zeros_like(scores)


def precision(scores, relevant, k=10):
    top = np.argsort(-scores, kind="stable")[:k]
    return float(relevant[top[scores[top] > 0]].sum() / k)


def compare(queries, profiles, lexical, semantic, background, need=None):
    corrected = semantic - background
    relevant = [
        np.array([
            bool(set(q["skills"]) & set(p["skills_offered"]) or set(q["services"]) & set(p["services"]))
            for p in profiles
        ])
        for q in queries
    ]
    methods = {
        "tf-idf": lexical,
        "embeddings": [spread(row) for row in semantic],
        "embeddings, corrected": [spread(row) for row in corrected],
        "hybrid": [
            SEMANTIC_WEIGHT * spread(row) + (1 - SEMANTIC_WEIGHT) * words for row, words in zip(corrected, lexical)
        ],
    }
    groups = {
        "tune": [q["split"] == "tune" for q in queries],
        "test": [q["split"] == "test" for q in queries],
        **{kind: [q["kind"] == kind for q in queries] for kind in ("el", "en", "term")},
    }
    results = {}
    for name, scores in methods.items():
        values = np.array([precision(row, real) for row, real in zip(scores, relevant)])
        results[name] = {group: float(values[mask].mean()) for group, mask in groups.items()}
    results["random"] = {group: float(np.mean([r.mean() for r, m in zip(relevant, mask) if m])) for group, mask in groups.items()}
    if need is not None:
        seekers = [i for i, p in enumerate(profiles) if p["skills_needed"]]
        wanted = [np.array([bool(set(q["skills"]) & set(profiles[i]["skills_needed"])) for i in seekers]) for q in queries]
        values = [precision(spread(row[seekers]), real) for row, real in zip(need - background_of(need, queries), wanted) if real.sum() >= 10]
        results["who needs it"] = {"all": float(np.mean(values))}
    return results


def background_of(similarities, queries):
    return similarities[[q["split"] == "tune" for q in queries]].mean(axis=0)


def run_evaluation():
    queries, encoder = load_queries(), Encoder()
    with psycopg.connect(DATABASE_URL) as conn:
        idf = dict(conn.execute("SELECT term, idf FROM search_terms").fetchall())
        postings = {}
        for term, profile, weight in conn.execute("SELECT term, profile_id::text, weight FROM profile_terms"):
            postings.setdefault(term, []).append((profile, weight))
        profiles = conn.cursor(row_factory=dict_row).execute(PROFILES).fetchall()
    if not idf:
        raise SystemExit("Δεν υπάρχει ευρετήριο. Τρέξε πρώτα: npm run ml search")
    positions = {profile["id"]: position for position, profile in enumerate(profiles)}
    lexical = [lexical_scores(query["query"], idf, postings, positions) for query in queries]
    vectors = np.array([encoder.query(query["query"]) for query in queries])
    print(f"Διανύσματα για {len(profiles)} προφίλ, περίπου ένα λεπτό", flush=True)
    offers = np.array([encoder.passage(offer_text(profile)) for profile in profiles])
    empty = np.zeros(offers.shape[1], offers.dtype)
    needs = np.array([encoder.passage(need_text(p)) if p["skills_needed"] else empty for p in profiles])
    semantic, need = vectors @ offers.T, vectors @ needs.T
    return compare(queries, profiles, lexical, semantic, background_of(semantic, queries), need)
