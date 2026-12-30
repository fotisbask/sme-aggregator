import hashlib
from pathlib import Path

import numpy as np
import psycopg

from ..config import DATABASE_URL
from .embeddings import MODEL_FOLDER, Encoder
from .features import PROFILES_QUERY, search_terms
from .runs import ml_run
from .spark import create_session, read_query

ENCODER_PROCESSES = 2
COMMON_QUERIES = Path(__file__).with_name("common_queries.txt")
TYPES = {"sme": "Small business", "young_entrepreneur": "Startup", "freelancer": "Freelancer"}


def offer_text(profile):
    parts = [TYPES[profile["type"]]]
    if profile["sector"]:
        parts.append(f"Sector: {profile['sector']}")
    if profile["services"]:
        parts.append(f"Services: {', '.join(profile['services'])}")
    if profile["skills_offered"]:
        parts.append(f"Skills: {', '.join(profile['skills_offered'])}")
    if profile["description"] and not profile["services"] and not profile["skills_offered"]:
        parts.append(profile["description"])
    return ". ".join(parts)


def need_text(profile):
    return f"Skills: {', '.join(profile['skills_needed'])}" if profile["skills_needed"] else None


def text_hash(profile):
    return hashlib.sha256(f"{offer_text(profile)}\n{need_text(profile)}".encode()).hexdigest()


def encode_partition(rows):
    encoder = None
    for row in rows:
        encoder = encoder or Encoder(MODEL_FOLDER)
        profile = row.asDict()
        need = need_text(profile)
        yield (
            profile["id"],
            text_hash(profile),
            encoder.passage(offer_text(profile)).tolist(),
            encoder.passage(need).tolist() if need else None,
        )


def changed_profiles(rows, stored):
    return [row for row in rows if stored.get(row["id"]) != text_hash(row.asDict())]


def as_vector(values):
    return None if values is None else "[" + ",".join(f"{value:.7g}" for value in values) + "]"


def save_embeddings(conn, embeddings):
    with conn.cursor() as cursor:
        cursor.executemany(
            """INSERT INTO profile_embeddings (profile_id, text_hash, offer, need) VALUES (%s, %s, %s, %s)
               ON CONFLICT (profile_id) DO UPDATE
               SET text_hash = excluded.text_hash, offer = excluded.offer, need = excluded.need""",
            [(id_, hash_, as_vector(offer), as_vector(need)) for id_, hash_, offer, need in embeddings],
        )


# Μερικά προφίλ μοιάζουν λίγο με κάθε ερώτηση και έβγαιναν παντού πρώτα.
# Αφαιρούμε από κάθε ερώτηση τη μέση ερώτηση: 64% -> 78% σωστά στη δεκάδα.
def background_vector(encoder):
    queries = COMMON_QUERIES.read_text(encoding="utf-8").splitlines()
    return np.mean([encoder.query(query) for query in queries], axis=0)


def save_background(conn, vector):
    conn.execute(
        """INSERT INTO query_background (model, vector) VALUES (%s, %s)
           ON CONFLICT (model) DO UPDATE SET vector = excluded.vector""",
        (MODEL_FOLDER.name, as_vector(vector.tolist())),
    )


def save_terms(conn, idf, weights):
    conn.execute("DELETE FROM search_terms")
    with conn.cursor() as cursor:
        with cursor.copy("COPY search_terms (term, idf) FROM STDIN") as copy:
            for row in idf:
                copy.write_row(row)
        with cursor.copy("COPY profile_terms (term, profile_id, weight) FROM STDIN") as copy:
            for row in weights:
                copy.write_row(row)


def run_search_index():
    spark = create_session("search-index")
    params = {"model": MODEL_FOLDER.name, "terms": "tf-idf"}
    try:
        with ml_run("search_index", params) as (_, metrics), psycopg.connect(DATABASE_URL) as conn:
            profiles = read_query(spark, PROFILES_QUERY).cache()
            stored = dict(conn.execute("SELECT profile_id::text, text_hash FROM profile_embeddings"))
            changed = changed_profiles(profiles.collect(), stored)
            embeddings = []
            if changed:
                frame = spark.createDataFrame(changed, profiles.schema)
                embeddings = frame.rdd.repartition(ENCODER_PROCESSES).mapPartitions(encode_partition).collect()
            idf, weights = search_terms(profiles)
            save_embeddings(conn, embeddings)
            save_background(conn, background_vector(Encoder(MODEL_FOLDER)))
            save_terms(conn, idf, weights)
            metrics.update(profiles=profiles.count(), encoded=len(embeddings), terms=len(idf), postings=len(weights))
        return metrics
    finally:
        spark.stop()
