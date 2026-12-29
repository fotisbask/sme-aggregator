from pyspark.sql import Window
from pyspark.sql import functions as F

from .features import PROFILES_QUERY, tfidf_vectors
from .runs import ml_run
from .spark import append_table, create_session, read_query

WEIGHTS = {"needs": 0.55, "mutual": 0.25, "context": 0.10, "region": 0.10}


def skill_weights(profiles):
    total = profiles.count()
    return (
        profiles.select(F.explode("skills_offered").alias("skill"))
        .groupBy("skill")
        .count()
        .select("skill", (F.log((F.lit(total) + 1) / (F.col("count") + 1)) + 1).alias("weight"))
    )


def need_coverage(profiles):
    needs = (
        profiles.select(F.col("id").alias("seeker"), F.explode("skills_needed").alias("skill"))
        .join(F.broadcast(skill_weights(profiles)), "skill", "left")
        .fillna(1.0, subset=["weight"])
    )
    totals = needs.groupBy("seeker").agg(F.sum("weight").alias("total"))
    offers = profiles.select(F.col("id").alias("provider"), F.explode("skills_offered").alias("skill"))
    return (
        needs.join(offers, "skill")
        .where("seeker <> provider")
        .groupBy("seeker", "provider")
        .agg(F.sum("weight").alias("covered"), F.sort_array(F.collect_set("skill")).alias("skills"))
        .join(totals, "seeker")
        .select("seeker", "provider", (F.col("covered") / F.col("total")).alias("coverage"), "skills")
    )


def score_pairs(vectors, coverage, weights=WEIGHTS):
    mine = coverage.select(
        F.col("seeker").alias("profile_id"),
        F.col("provider").alias("partner_id"),
        F.col("coverage").alias("needs_covered"),
        F.col("skills").alias("partner_offers"),
    )
    theirs = coverage.select(
        F.col("provider").alias("profile_id"),
        F.col("seeker").alias("partner_id"),
        F.col("coverage").alias("partner_covered"),
        F.col("skills").alias("partner_needs"),
    )
    details = vectors.select("id", "features", "region", (F.size("skills_needed") > 0).alias("has_needs"))
    left = details.select([F.col(c).alias(f"a_{c}") for c in details.columns])
    right = details.select([F.col(c).alias(f"b_{c}") for c in details.columns])
    cosine = F.udf(lambda a, b: float(a.dot(b)), "double", useArrow=False)

    skills = F.when(
        F.col("a_has_needs"),
        weights["needs"] * F.col("needs_covered") + weights["mutual"] * F.col("partner_covered"),
    ).otherwise((weights["needs"] + weights["mutual"]) * F.col("partner_covered"))
    same_region = F.coalesce(F.col("a_region") == F.col("b_region"), F.lit(False)).cast("double")

    return (
        mine.join(theirs, ["profile_id", "partner_id"], "full")
        .fillna(0.0, subset=["needs_covered", "partner_covered"])
        .withColumn("partner_offers", F.coalesce("partner_offers", F.array().cast("array<string>")))
        .withColumn("partner_needs", F.coalesce("partner_needs", F.array().cast("array<string>")))
        .join(F.broadcast(left), F.col("profile_id") == F.col("a_id"))
        .join(F.broadcast(right), F.col("partner_id") == F.col("b_id"))
        .withColumn(
            "score",
            skills + weights["context"] * cosine("a_features", "b_features") + weights["region"] * same_region,
        )
    )


def top_partners(pairs, k):
    order = Window.partitionBy("profile_id").orderBy(F.desc("score"), "partner_id")
    return (
        pairs.withColumn("rank", F.row_number().over(order))
        .where(F.col("rank") <= k)
        .select("profile_id", "rank", "partner_id", "score", "needs_covered", "partner_offers", "partner_needs")
    )


def evaluate(profiles, coverage, partners):
    total = profiles.count()
    seekers = profiles.where(F.size("skills_needed") > 0).select(F.col("id").alias("profile_id"))
    recommended = partners.join(seekers, "profile_id").agg(F.avg("needs_covered")).first()[0] or 0.0
    possible = seekers.count() * (total - 1)
    random_choice = (coverage.agg(F.sum("coverage")).first()[0] or 0.0) / possible if possible else 0.0
    counts = partners.agg(
        F.count("*").alias("pairs"),
        F.countDistinct("profile_id").alias("served"),
        F.countDistinct("partner_id").alias("recommended"),
        F.avg(((F.size("partner_offers") > 0) & (F.size("partner_needs") > 0)).cast("double")).alias("mutual"),
    ).first()
    return {
        "profiles": total,
        "pairs": counts.pairs,
        "profiles_with_partners": round(counts.served / total, 4),
        "needs_covered": round(recommended, 4),
        "random_baseline": round(random_choice, 4),
        "mutual_matches": round(counts.mutual or 0.0, 4),
        "distinct_partners": round(counts.recommended / total, 4),
    }


def run_matchmaking(k=10):
    spark = create_session("potential-partners")
    try:
        with ml_run("matchmaking", {"k": k, "weights": WEIGHTS}) as (run_id, metrics):
            profiles = read_query(spark, PROFILES_QUERY).cache()
            vectors, _ = tfidf_vectors(profiles)
            coverage = need_coverage(profiles).cache()
            partners = top_partners(score_pairs(vectors.cache(), coverage), k).cache()
            append_table(
                partners.drop("needs_covered").withColumn("run_id", F.lit(run_id)),
                "potential_partners",
            )
            metrics.update(evaluate(profiles, coverage, partners))
        return metrics
    finally:
        spark.stop()
