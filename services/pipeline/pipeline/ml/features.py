from pyspark.ml import Pipeline
from pyspark.ml.feature import IDF, CountVectorizer, Normalizer, RegexTokenizer, StopWordsRemover
from pyspark.sql import functions as F

PROFILES_QUERY = """
SELECT id::text AS id, type::text AS type, name, description, sector, region,
       services, skills_offered, skills_needed, attributes ->> 'city' AS city
FROM profiles
WHERE is_active
"""


SECTOR_PREFIX = "sector:"


def with_text(profiles, include_sector=False):
    text = F.lower(F.concat_ws(" ", "description", F.concat_ws(" ", "services")))
    for column in ("name", "city"):
        value = F.lower(F.coalesce(F.col(column), F.lit("")))
        text = F.when(value != "", F.replace(text, value, F.lit(" "))).otherwise(text)
    skills = F.transform("skills_offered", lambda skill: F.replace(skill, F.lit(" "), F.lit("_")))
    if include_sector:
        sector = F.array_compact(F.array(F.concat(F.lit(SECTOR_PREFIX), "sector")))
        skills = F.concat(skills, sector)
    return profiles.withColumn("text", text).withColumn("skill_tokens", skills)


def tfidf_vectors(profiles, min_df=2, max_df=0.5, include_sector=False):
    words = Pipeline(stages=[
        RegexTokenizer(inputCol="text", outputCol="words", pattern=r"[^\p{L}]+", minTokenLength=2),
        StopWordsRemover(inputCol="words", outputCol="clean_words"),
    ])
    prepared = with_text(profiles, include_sector)
    tokens = words.fit(prepared).transform(prepared).withColumn(
        "tokens", F.concat("clean_words", "skill_tokens")
    )
    weights = Pipeline(stages=[
        CountVectorizer(inputCol="tokens", outputCol="counts", minDF=min_df, maxDF=max_df),
        IDF(inputCol="counts", outputCol="tfidf"),
        Normalizer(inputCol="tfidf", outputCol="features"),
    ]).fit(tokens)
    vectors = weights.transform(tokens)
    return vectors, weights.stages[0].vocabulary
