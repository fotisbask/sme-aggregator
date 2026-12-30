import argparse
import logging
import os
import sys

import psycopg

from .config import DATABASE_URL
from .connectors import CONNECTORS, get_connector
from .sync import MODES, run_sync
from .worker import run_worker


def build_parser():
    parser = argparse.ArgumentParser(prog="python -m pipeline")
    commands = parser.add_subparsers(dest="command", required=True)

    sync = commands.add_parser("sync", help="harvest profiles from a source into the repository")
    sync.add_argument("source", choices=[*CONNECTORS, "all"])
    sync.add_argument("--mode", choices=MODES, default="incremental")
    sync.add_argument("--file", help="read a local CSV export instead of calling the platform (freelancemarket)")

    ml = commands.add_parser("ml", help="run a Spark ML scenario and store its results")
    ml.add_argument("scenario", choices=["similarity", "matchmaking", "clustering", "personal", "search", "all"])
    ml.add_argument("-k", type=int, default=10, help="results per profile (similarity, matchmaking)")

    benchmark = commands.add_parser("benchmark", help="compare exact and approximate search on synthetic profiles")
    benchmark.add_argument("--size", type=int, default=1_200_000)
    benchmark.add_argument("--queries", type=int, default=500)

    commands.add_parser("evaluate-personal", help="measure personal recommendations on simulated users")

    commands.add_parser("evaluate-search", help="compare TF-IDF, embeddings and hybrid search")

    commands.add_parser("worker", help="wait for sync jobs from the queue and run them")
    commands.add_parser("sources", help="list available connectors")
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    for name in ("httpx", "py4j"):
        logging.getLogger(name).setLevel(logging.WARNING)

    if args.command == "ml":
        from .ml.clustering import run_clustering
        from .ml.matchmaking import run_matchmaking
        from .ml.personalization import run_personalization
        from .ml.search_index import run_search_index
        from .ml.similarity import run_similarity

        scenarios = {
            "similarity": lambda: run_similarity(args.k),
            "matchmaking": lambda: run_matchmaking(args.k),
            "clustering": run_clustering,
            "personal": run_personalization,
            "search": run_search_index,
        }
        for name in scenarios if args.scenario == "all" else [args.scenario]:
            metrics = scenarios[name]()
            print(name, " ".join(f"{key}={value}" for key, value in metrics.items()), flush=True)
        return 0

    if args.command == "benchmark":
        os.environ["OPENBLAS_NUM_THREADS"] = "1"
        from .ml.benchmark import run_benchmark

        metrics = run_benchmark(args.size, args.queries)
        print(f"{'method':18}{'settings':30}{'recall':>8}{'ms':>9}{'p95':>9}{'speedup':>9}{'MB':>8}")
        print(f"{'exact':18}{'':30}{1:8.4f}{metrics['exact']['ms']:9.3f}{metrics['exact']['p95_ms']:9.3f}{1:9.1f}{metrics['exact']['memory_mb']:8.0f}")
        for row in metrics["methods"]:
            settings = " ".join(f"{key}={value}" for key, value in row["settings"].items())
            print(f"{row['method']:18}{settings:30}{row['recall']:8.4f}{row['ms']:9.3f}{row['p95_ms']:9.3f}{row['speedup']:9.1f}{row['memory_mb']:8.0f}")
        print("Spark built-in LSH:", metrics["spark_builtin"])
        return 0

    if args.command == "evaluate-personal":
        from .ml.personalization_eval import run_evaluation

        for users, scores in run_evaluation().items():
            print(f"users={users}", " ".join(f"{name}={value:.3f}" for name, value in scores.items()))
        return 0

    if args.command == "evaluate-search":
        from .ml.search_eval import run_evaluation

        for name, scores in run_evaluation().items():
            print(f"{name:28}", " ".join(f"{group}={value:.3f}" for group, value in scores.items()))
        return 0

    if args.command == "worker":
        run_worker()
        return 0

    if args.command == "sources":
        for key, connector in CONNECTORS.items():
            print(f"{key:16} {connector.name:16} {connector.url}")
        return 0

    keys = list(CONNECTORS) if args.source == "all" else [args.source]
    if args.file and keys != ["freelancemarket"]:
        print("--file is only supported for freelancemarket", file=sys.stderr)
        return 2

    with psycopg.connect(DATABASE_URL, autocommit=True) as conn:
        for key in keys:
            options = {"csv_path": args.file} if args.file else {}
            stats = run_sync(conn, get_connector(key, **options), args.mode)
            if stats is None:
                continue
            summary = " ".join(f"{name}={count}" for name, count in stats.items())
            print(f"{key:16} {args.mode:12} {summary}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
