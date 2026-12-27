import argparse
import logging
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

    commands.add_parser("worker", help="wait for sync jobs from the queue and run them")
    commands.add_parser("sources", help="list available connectors")
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)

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
