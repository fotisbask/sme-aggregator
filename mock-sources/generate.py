import argparse
import csv
import json
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"
SMEHUB_FILE = DATA_DIR / "smehub_companies.json"
STARTUPNEST_FILE = DATA_DIR / "startupnest_startups.json"
FREELANCEMARKET_FILE = DATA_DIR / "freelancemarket_freelancers.csv"

PERIOD_START = datetime(2026, 9, 1, tzinfo=timezone.utc)
PERIOD_END = datetime(2026, 12, 15, tzinfo=timezone.utc)

CITIES = [
    ("Athens", "Attica"),
    ("Piraeus", "Attica"),
    ("Patras", "Western Greece"),
    ("Thessaloniki", "Central Macedonia"),
    ("Heraklion", "Crete"),
    ("Chania", "Crete"),
    ("Ioannina", "Epirus"),
    ("Larissa", "Thessaly"),
    ("Volos", "Thessaly"),
    ("Kalamata", "Peloponnese"),
    ("Rhodes", "South Aegean"),
    ("Corfu", "Ionian Islands"),
    ("Kavala", "Eastern Macedonia and Thrace"),
    ("Chios", "North Aegean"),
]
CITY_WEIGHTS = [18, 6, 10, 14, 6, 4, 4, 4, 4, 4, 4, 4, 3, 2]

SME_SECTORS = {
    "tourism": {
        "industry": ["Tourism", "Hospitality & Tourism", "Travel"],
        "nouns": ["Stays", "Suites", "Tours", "Travel", "Villas"],
        "services": ["guesthouse accommodation", "boutique hotel stays", "guided city tours", "island hopping packages", "event hosting", "wine tasting tours"],
        "offers": ["hospitality", "customer support", "project management"],
        "needs": ["web development", "digital marketing", "photography", "social media", "seo", "translation", "e-commerce", "video production"],
        "sentences": [
            "We welcome visitors from all over Europe throughout the season.",
            "Our guests value authentic local experiences and personal service.",
            "We work closely with local producers and tour guides.",
            "Most bookings still come through online travel agencies.",
        ],
    },
    "agrifood": {
        "industry": ["Agri-food", "Food & Beverage", "Agriculture"],
        "nouns": ["Olive Co.", "Foods", "Farms", "Dairy", "Winery", "Honey"],
        "services": ["extra virgin olive oil", "organic honey", "local wine production", "feta and dairy products", "fresh produce distribution", "traditional pastries"],
        "offers": ["food production", "quality control", "logistics"],
        "needs": ["e-commerce", "graphic design", "digital marketing", "logistics", "data analysis", "sales", "photography"],
        "sentences": [
            "Our products are certified organic and exported to several countries.",
            "We are a family business with three generations of experience.",
            "We want to reach more customers abroad through online channels.",
            "Harvest and packaging take place at our own facilities.",
        ],
    },
    "software": {
        "industry": ["Software", "IT Services", "Information Technology"],
        "nouns": ["Soft", "Labs", "Digital", "Systems", "Code"],
        "services": ["custom software development", "saas platform", "it support contracts", "cloud migration", "mobile applications", "data platforms"],
        "offers": ["web development", "backend development", "cloud infrastructure", "mobile development", "cybersecurity", "data analysis"],
        "needs": ["sales", "ux design", "digital marketing", "legal advice", "fundraising", "accounting"],
        "sentences": [
            "Our engineering team builds reliable systems for clients in Greece and abroad.",
            "We use agile methods and deliver in short iterations.",
            "Most of our clients are small and medium businesses going digital.",
            "We maintain long term support contracts with our customers.",
        ],
    },
    "retail": {
        "industry": ["Retail", "Commerce", "Retail Trade"],
        "nouns": ["Store", "Boutique", "Market", "Shop", "Home"],
        "services": ["clothing and accessories", "home goods", "consumer electronics", "bookshop", "handmade jewellery", "sports equipment"],
        "offers": ["sales", "customer support"],
        "needs": ["e-commerce", "web development", "social media", "photography", "accounting", "seo", "graphic design"],
        "sentences": [
            "We run physical stores and want to grow our online presence.",
            "Our customers return for the quality and the personal advice.",
            "We stock products from Greek designers and makers.",
            "Seasonal campaigns drive a large part of our sales.",
        ],
    },
    "manufacturing": {
        "industry": ["Manufacturing", "Industry", "Industrial Production"],
        "nouns": ["Metalworks", "Industries", "Furniture", "Packaging", "Plastics"],
        "services": ["metal fabrication", "custom furniture manufacturing", "packaging production", "3d printing services", "industrial components", "cnc machining"],
        "offers": ["manufacturing", "quality control", "supply chain"],
        "needs": ["data analysis", "cloud infrastructure", "renewable energy", "logistics", "business consulting", "machine learning"],
        "sentences": [
            "Our production line serves industrial clients across the Balkans.",
            "We invest in automation to improve quality and reduce waste.",
            "We are ISO certified and follow strict quality procedures.",
            "We are exploring predictive maintenance for our machines.",
        ],
    },
    "health": {
        "industry": ["Health", "Healthcare & Wellness", "Wellness"],
        "nouns": ["Clinic", "Wellness", "Care", "Physio", "Health"],
        "services": ["physiotherapy sessions", "yoga and pilates classes", "nutrition counselling", "dental care", "diagnostic services", "home care"],
        "offers": ["customer support", "project management"],
        "needs": ["web development", "social media", "accounting", "mobile development", "copywriting", "legal advice"],
        "sentences": [
            "Our certified team offers personalised care to every patient.",
            "We want patients to book appointments online.",
            "We combine modern equipment with a friendly environment.",
            "We cooperate with doctors and insurance providers in the area.",
        ],
    },
    "education": {
        "industry": ["Education", "Training", "Education & Training"],
        "nouns": ["Academy", "School", "Learning", "Institute", "Tutors"],
        "services": ["language courses", "exam preparation tutoring", "coding bootcamp", "online courses", "professional certifications", "summer camps"],
        "offers": ["project management", "translation"],
        "needs": ["video production", "web development", "graphic design", "digital marketing", "mobile development"],
        "sentences": [
            "We teach students of all ages in small groups.",
            "Our online courses reach learners across the country.",
            "Experienced teachers design every curriculum.",
            "We prepare students for international certifications.",
        ],
    },
    "logistics": {
        "industry": ["Logistics", "Transport & Logistics", "Shipping"],
        "nouns": ["Logistics", "Cargo", "Freight", "Express", "Transport"],
        "services": ["courier services", "warehousing", "freight forwarding", "last mile delivery", "cold chain transport", "customs brokerage"],
        "offers": ["logistics", "supply chain"],
        "needs": ["data analysis", "mobile development", "cloud infrastructure", "sales", "machine learning"],
        "sentences": [
            "Our fleet covers mainland Greece and the islands.",
            "We handle shipments for e-shops and wholesalers.",
            "Real time tracking is a priority for our customers.",
            "We want to optimise routes and reduce fuel costs.",
        ],
    },
    "energy": {
        "industry": ["Energy", "Renewable Energy", "Energy Services"],
        "nouns": ["Energy", "Solar", "Power", "Green"],
        "services": ["solar panel installation", "energy audits", "ev charging stations", "heat pump installation", "energy consulting"],
        "offers": ["renewable energy", "project management"],
        "needs": ["data analysis", "legal advice", "fundraising", "digital marketing", "sales"],
        "sentences": [
            "We help households and businesses lower their energy bills.",
            "Our engineers design and install systems end to end.",
            "Subsidy programmes make our solutions affordable.",
            "We monitor installed systems and offer maintenance.",
        ],
    },
}
PLACES = ["Aegean", "Ionian", "Achaia", "Olympus", "Delphi", "Kalamata", "Cretan", "Hellenic", "Meteora", "Peloponnese", "Pindos", "Cycladic", "Epirus", "Macedonian"]
LEGAL_SUFFIXES = ["", "", " S.A.", " Ltd", " & Co", " P.C."]
COMPANY_SIZES = ["1-9", "10-49", "50-249"]

FREELANCE_CATEGORIES = {
    "Development": {
        "skills": ["Web Dev", "Backend", "Mobile apps", "DevOps", "Security", "API development"],
        "headlines": ["Full stack developer", "Backend engineer", "Mobile app developer", "DevOps engineer"],
        "services": ["website development", "api integration", "app development", "server maintenance"],
    },
    "Design & Creative": {
        "skills": ["UI/UX Design", "Logo Design", "Photography", "Videography", "Branding"],
        "headlines": ["Product designer", "Graphic designer", "Photographer", "Video creator"],
        "services": ["brand identity", "website design", "product photography", "promotional videos"],
    },
    "Marketing": {
        "skills": ["SEO", "Social Media Mgmt", "Growth marketing", "Content writing", "B2B sales"],
        "headlines": ["Digital marketer", "SEO specialist", "Social media manager", "Growth consultant"],
        "services": ["seo audits", "social media campaigns", "email marketing", "lead generation"],
    },
    "Writing & Translation": {
        "skills": ["Translation (EN-EL)", "Content writing", "Localization"],
        "headlines": ["Translator", "Copywriter", "Localization specialist"],
        "services": ["website translation", "blog articles", "product descriptions", "menu translation"],
    },
    "Data & AI": {
        "skills": ["Data science", "ML", "Analytics"],
        "headlines": ["Data analyst", "Machine learning engineer", "BI consultant"],
        "services": ["sales dashboards", "demand forecasting", "customer segmentation", "data cleaning"],
    },
    "Finance & Legal": {
        "skills": ["Bookkeeping", "Tax advice", "Contracts", "Investor relations", "Strategy consulting"],
        "headlines": ["Accountant", "Business lawyer", "Startup advisor", "Financial consultant"],
        "services": ["monthly bookkeeping", "company formation", "contract review", "pitch deck review"],
    },
    "Operations": {
        "skills": ["Logistics", "Supply chain", "PM", "Customer support"],
        "headlines": ["Operations consultant", "Project manager", "Supply chain specialist"],
        "services": ["process mapping", "vendor management", "project coordination", "customer service setup"],
    },
}
FREELANCE_WEIGHTS = [26, 18, 18, 10, 10, 10, 8]
FREELANCE_NEEDS = ["Bookkeeping", "Contracts", "Web Dev", "SEO", "Branding"]
CLIENT_TYPES = ["small businesses", "startups", "e-shops", "tourism businesses", "agencies", "manufacturers"]
FREELANCE_SENTENCES = [
    "I work remotely with clients across Europe.",
    "I care about clear communication and deadlines.",
    "I have delivered more than fifty projects so far.",
    "I enjoy long term collaborations with growing teams.",
]
FIRST_NAMES = ["Maria", "Giorgos", "Eleni", "Nikos", "Katerina", "Dimitris", "Sofia", "Kostas", "Anna", "Yannis", "Despina", "Panos", "Ioanna", "Christos", "Vasiliki", "Alexandros"]
LAST_INITIALS = "ABDEGKLMNPRSTVZ"
LANGUAGES = ["Greek", "English", "German", "French", "Italian"]

STARTUP_DOMAINS = {
    "agritech": {
        "products": ["crop monitoring app", "farm to table marketplace", "smart irrigation sensors"],
        "audience": "farmers and food producers",
        "strengths": ["Backend", "Data science", "Mobile apps", "ML"],
        "seeking": ["Growth marketing", "B2B sales", "Food production", "Fundraising", "UI/UX"],
        "sentences": ["We are piloting with cooperatives in the Peloponnese.", "Our goal is to reduce water use in agriculture."],
    },
    "traveltech": {
        "products": ["local experiences booking platform", "smart hotel concierge", "island transfer app"],
        "audience": "travellers and small hotels",
        "strengths": ["Web Dev", "Mobile apps", "Backend"],
        "seeking": ["Hospitality", "Growth marketing", "UI/UX", "Translation (EN-EL)", "Investor relations"],
        "sentences": ["We partner with independent hotels and guides.", "Our first users are visitors to the Greek islands."],
    },
    "healthtech": {
        "products": ["appointment booking platform", "remote physiotherapy app", "nutrition tracking app"],
        "audience": "clinics and patients",
        "strengths": ["Mobile apps", "Backend", "Data science"],
        "seeking": ["Contracts", "B2B sales", "UI/UX", "Fundraising"],
        "sentences": ["We are testing our product with clinics in Athens.", "Privacy and security are central to our design."],
    },
    "edtech": {
        "products": ["adaptive learning platform", "language exchange app", "exam preparation app"],
        "audience": "students and tutors",
        "strengths": ["Web Dev", "ML", "Backend"],
        "seeking": ["Videography", "Growth marketing", "Content writing", "UI/UX"],
        "sentences": ["Hundreds of students already use our beta.", "We work with teachers to create the content."],
    },
    "fintech": {
        "products": ["invoicing tool for freelancers", "micro loans platform", "expense tracking app"],
        "audience": "freelancers and small businesses",
        "strengths": ["Backend", "Security", "Data science"],
        "seeking": ["Contracts", "Bookkeeping", "Growth marketing", "Investor relations"],
        "sentences": ["We are preparing for regulatory approval.", "Our product connects to Greek banks through open banking."],
    },
    "cleantech": {
        "products": ["energy monitoring platform", "solar sharing marketplace", "ev charging network app"],
        "audience": "households and businesses",
        "strengths": ["Data science", "DevOps", "Backend"],
        "seeking": ["Renewable energy", "Contracts", "B2B sales", "Fundraising"],
        "sentences": ["We aim to make renewable energy accessible to everyone.", "We are running a pilot with a municipality."],
    },
    "e-commerce": {
        "products": ["marketplace for Greek makers", "subscription box service", "social shopping app"],
        "audience": "local makers and online shoppers",
        "strengths": ["Web Dev", "Growth marketing", "Analytics"],
        "seeking": ["Logistics", "Photography", "Branding", "Supply chain"],
        "sentences": ["We ship handmade products across Europe.", "Our community of makers grows every month."],
    },
    "logistics tech": {
        "products": ["route optimisation software", "warehouse management app", "last mile delivery platform"],
        "audience": "couriers and e-shops",
        "strengths": ["ML", "Backend", "Mobile apps"],
        "seeking": ["Logistics", "B2B sales", "Fundraising", "UI/UX"],
        "sentences": ["We reduce delivery times for small couriers.", "Our algorithms were developed at a Greek university."],
    },
}
STARTUP_PREFIXES = ["Agro", "Olive", "Sea", "Helio", "Medi", "Edu", "Pay", "Cargo", "Green", "Myrto", "Aura", "Kyma"]
STARTUP_SUFFIXES = ["ly", "Hub", "Mind", "Flow", "Nest", "Wave", "Bit", "Loop", "Go", "Lab"]
STAGES = ["idea", "pre-seed", "seed"]


def random_time(rng, start=PERIOD_START, end=PERIOD_END):
    seconds = int((end - start).total_seconds())
    return start + timedelta(seconds=rng.randint(0, seconds))


def iso(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def slugify(text):
    return "".join(ch.lower() if ch.isalnum() else "-" for ch in text).strip("-").replace("--", "-")


def make_company(rng, company_id, modified):
    sector = rng.choice(list(SME_SECTORS))
    spec = SME_SECTORS[sector]
    city, region = rng.choices(CITIES, CITY_WEIGHTS)[0]
    name = f"{rng.choice(PLACES)} {rng.choice(spec['nouns'])}{rng.choice(LEGAL_SUFFIXES)}"
    services = rng.sample(spec["services"], rng.randint(2, 3))
    about = " ".join([
        f"{name} is a {rng.choice(['small', 'family run', 'growing', 'well established'])} business based in {city}.",
        f"We offer {', '.join(services[:-1])} and {services[-1]}.",
        *rng.sample(spec["sentences"], 2),
    ])
    slug = slugify(name)
    return {
        "company_id": company_id,
        "legal_name": name,
        "about": about,
        "industry": rng.choice(spec["industry"]),
        "city": city,
        "region": region,
        "offerings": services,
        "capabilities": rng.sample(spec["offers"], min(len(spec["offers"]), rng.randint(1, 3))),
        "looking_for": rng.sample(spec["needs"], rng.randint(1, 3)),
        "employees": rng.choices(COMPANY_SIZES, [60, 30, 10])[0],
        "languages": ["el", "en"] if rng.random() < 0.8 else ["el"],
        "tags": [sector, city.lower()],
        "website": f"https://{slug}.example",
        "contact_email": f"info@{slug}.example",
        "last_modified": iso(modified),
    }


def make_startup(rng, number, modified):
    domain = rng.choice(list(STARTUP_DOMAINS))
    spec = STARTUP_DOMAINS[domain]
    city, _ = rng.choices(CITIES, CITY_WEIGHTS)[0]
    name = f"{rng.choice(STARTUP_PREFIXES)}{rng.choice(STARTUP_SUFFIXES)}"
    product = rng.choice(spec["products"])
    slug = f"{slugify(name)}-{number}"
    return {
        "id": f"sn_{number:05d}",
        "startup": {
            "name": name,
            "pitch": f"{name} is building a {product} for {spec['audience']}. {rng.choice(spec['sentences'])}",
            "stage": rng.choice(STAGES),
            "domain": domain,
        },
        "location": {"city": city, "country": "GR"},
        "team_size": rng.randint(1, 8),
        "team_strengths": ", ".join(rng.sample(spec["strengths"], rng.randint(1, 3))),
        "seeking": [
            {"role": role, "type": rng.choice(["cofounder", "freelancer", "partner"])}
            for role in rng.sample(spec["seeking"], rng.randint(1, 3))
        ],
        "products": [product],
        "public_links": {
            "profile": f"https://startupnest.example/s/{slug}",
            "website": f"https://{slug}.example",
        },
        "updated": int(modified.timestamp()),
    }


def make_freelancer(rng, number, modified):
    category = rng.choices(list(FREELANCE_CATEGORIES), FREELANCE_WEIGHTS)[0]
    spec = FREELANCE_CATEGORIES[category]
    city, _ = rng.choices(CITIES, CITY_WEIGHTS)[0]
    headline = rng.choice(spec["headlines"])
    services = rng.sample(spec["services"], rng.randint(1, 3))
    languages = ["Greek", "English"] + rng.sample(LANGUAGES[2:], rng.choice([0, 0, 1]))
    return {
        "freelancer_ref": f"FM-{number:06d}",
        "display_name": f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_INITIALS)}.",
        "headline": headline,
        "bio": " ".join([
            f"{headline} with {rng.randint(2, 15)} years of experience.",
            f"I help {rng.choice(CLIENT_TYPES)} with {' and '.join(services)}.",
            rng.choice(FREELANCE_SENTENCES),
        ]),
        "primary_category": category,
        "skills": "|".join(rng.sample(spec["skills"], rng.randint(2, min(4, len(spec["skills"]))))),
        "services": "|".join(services),
        "looking_for": rng.choice(FREELANCE_NEEDS) if rng.random() < 0.2 else "",
        "location": f"{city}, Greece",
        "hourly_rate_eur": rng.choice([15, 20, 25, 30, 35, 40, 50, 60]),
        "languages": ";".join(languages),
        "profile_link": f"https://freelancemarket.example/f/{number}",
        "updated_on": modified.strftime("%d/%m/%Y"),
    }


FREELANCE_COLUMNS = list(make_freelancer(random.Random(0), 0, PERIOD_START))


def write_json(path, records):
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FREELANCE_COLUMNS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def read_csv(path):
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def generate(seed, companies, startups, freelancers):
    rng = random.Random(seed)
    company_records = [make_company(rng, 1000 + i, random_time(rng)) for i in range(companies)]
    startup_records = [make_startup(rng, i + 1, random_time(rng)) for i in range(startups)]
    freelancer_records = [make_freelancer(rng, i + 1, random_time(rng)) for i in range(freelancers)]

    company_records[7]["legal_name"] = "   "
    company_records[42]["legal_name"] = ""
    startup_records[11]["public_links"]["profile"] = ""
    freelancer_records[5]["freelancer_ref"] = ""
    freelancer_records[50]["display_name"] = ""

    DATA_DIR.mkdir(exist_ok=True)
    write_json(SMEHUB_FILE, company_records)
    write_json(STARTUPNEST_FILE, startup_records)
    write_csv(FREELANCEMARKET_FILE, freelancer_records)
    return len(company_records), len(startup_records), len(freelancer_records)


def main():
    parser = argparse.ArgumentParser(description="Generate mock datasets for the three source platforms")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--companies", type=int, default=400)
    parser.add_argument("--startups", type=int, default=200)
    parser.add_argument("--freelancers", type=int, default=500)
    args = parser.parse_args()
    counts = generate(args.seed, args.companies, args.startups, args.freelancers)
    print("SME Hub companies: %d, StartupNest startups: %d, FreelanceMarket freelancers: %d" % counts)


if __name__ == "__main__":
    main()
