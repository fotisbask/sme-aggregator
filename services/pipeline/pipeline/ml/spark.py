import os
import sys
from urllib.parse import unquote, urlsplit

from pyspark.sql import SparkSession

from ..config import DATABASE_URL, POSTGRES_JAR, SPARK_MEMORY


def create_session(app_name):
    os.environ.setdefault("PYSPARK_PYTHON", sys.executable)
    spark = (
        SparkSession.builder.master("local[*]")
        .appName(app_name)
        .config("spark.jars", POSTGRES_JAR)
        .config("spark.driver.memory", SPARK_MEMORY)
        .config("spark.sql.shuffle.partitions", "8")
        .config("spark.ui.enabled", "false")
        .config("spark.ui.showConsoleProgress", "false")
        .getOrCreate()
    )
    spark.sparkContext.setLogLevel("ERROR")
    return spark


def jdbc_options(database_url=DATABASE_URL):
    url = urlsplit(database_url)
    return {
        "url": f"jdbc:postgresql://{url.hostname}:{url.port or 5432}{url.path}?stringtype=unspecified",
        "user": unquote(url.username or ""),
        "password": unquote(url.password or ""),
        "driver": "org.postgresql.Driver",
    }


def read_query(spark, query):
    return spark.read.format("jdbc").options(**jdbc_options()).option("query", query).load()


def append_table(frame, table):
    frame.write.format("jdbc").options(**jdbc_options()).option("dbtable", table).mode("append").save()
