import argparse
import random
from datetime import datetime, timezone

from generate import (
    FREELANCEMARKET_FILE,
    SMEHUB_FILE,
    STARTUPNEST_FILE,
    SME_SECTORS,
    iso,
    make_company,
    make_freelancer,
    make_startup,
    read_csv,
    read_json,
    write_csv,
    write_json,
)

EXTRA_SENTENCES = [
    "We recently expanded our team.",
    "We are open to new partnerships this year.",
    "We have just launched a new service line.",
]


def mutate_companies(rng, records, now, updates, new, remove):
    for record in rng.sample(records, min(updates, len(records))):
        pool = [need for spec in SME_SECTORS.values() for need in spec["needs"] if need not in record["looking_for"]]
        record["looking_for"].append(rng.choice(pool))
        record["about"] = f"{record['about']} {rng.choice(EXTRA_SENTENCES)}"
        record["last_modified"] = iso(now)
    next_id = max(r["company_id"] for r in records) + 1
    records.extend(make_company(rng, next_id + i, now) for i in range(new))
    for _ in range(min(remove, len(records))):
        records.pop(rng.randrange(len(records)))


def mutate_startups(rng, records, now, updates, new):
    for record in rng.sample(records, min(updates, len(records))):
        record["startup"]["stage"] = "seed"
        record["startup"]["pitch"] = f"{record['startup']['pitch']} {rng.choice(EXTRA_SENTENCES)}"
        record["updated"] = int(now.timestamp())
    next_number = max(int(r["id"].removeprefix("sn_")) for r in records) + 1
    records.extend(make_startup(rng, next_number + i, now) for i in range(new))


def mutate_freelancers(rng, rows, now, updates, new):
    for row in rng.sample(rows, min(updates, len(rows))):
        row["hourly_rate_eur"] = str(int(row["hourly_rate_eur"]) + 5)
        row["bio"] = f"{row['bio']} {rng.choice(EXTRA_SENTENCES)}"
        row["updated_on"] = now.strftime("%d/%m/%Y")
    numbers = [int(r["freelancer_ref"].removeprefix("FM-")) for r in rows if r["freelancer_ref"]]
    next_number = max(numbers) + 1
    rows.extend(make_freelancer(rng, next_number + i, now) for i in range(new))


def main():
    parser = argparse.ArgumentParser(description="Simulate changes in the mock platforms")
    parser.add_argument("--updates", type=int, default=10)
    parser.add_argument("--new", type=int, default=5)
    parser.add_argument("--remove", type=int, default=3)
    parser.add_argument("--seed", type=int)
    args = parser.parse_args()

    rng = random.Random(args.seed)
    now = datetime.now(timezone.utc).replace(microsecond=0)

    companies = read_json(SMEHUB_FILE)
    mutate_companies(rng, companies, now, args.updates, args.new, args.remove)
    write_json(SMEHUB_FILE, companies)

    startups = read_json(STARTUPNEST_FILE)
    mutate_startups(rng, startups, now, args.updates, args.new)
    write_json(STARTUPNEST_FILE, startups)

    freelancers = read_csv(FREELANCEMARKET_FILE)
    mutate_freelancers(rng, freelancers, now, args.updates, args.new)
    write_csv(FREELANCEMARKET_FILE, freelancers)

    print(
        f"Per source: {args.updates} updated, {args.new} new. "
        f"SME Hub: {args.remove} removed."
    )


if __name__ == "__main__":
    main()
