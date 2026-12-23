import re
from datetime import datetime, timezone

SKILL_ALIASES = {
    "web dev": "web development",
    "website development": "web development",
    "frontend": "web development",
    "front-end development": "web development",
    "ui/ux": "ux design",
    "ux/ui": "ux design",
    "ui/ux design": "ux design",
    "ux": "ux design",
    "product design": "ux design",
    "backend": "backend development",
    "back-end": "backend development",
    "api development": "backend development",
    "mobile apps": "mobile development",
    "app development": "mobile development",
    "ml": "machine learning",
    "ai": "machine learning",
    "data science": "data analysis",
    "analytics": "data analysis",
    "growth marketing": "digital marketing",
    "online marketing": "digital marketing",
    "social media mgmt": "social media",
    "social media management": "social media",
    "search engine optimization": "seo",
    "devops": "cloud infrastructure",
    "cloud": "cloud infrastructure",
    "security": "cybersecurity",
    "bookkeeping": "accounting",
    "tax advice": "accounting",
    "legal": "legal advice",
    "contracts": "legal advice",
    "investor relations": "fundraising",
    "translation (en-el)": "translation",
    "localization": "translation",
    "video editing": "video production",
    "videography": "video production",
    "branding": "graphic design",
    "logo design": "graphic design",
    "content writing": "copywriting",
    "ecommerce": "e-commerce",
    "online store": "e-commerce",
    "strategy consulting": "business consulting",
    "consulting": "business consulting",
    "pm": "project management",
    "b2b sales": "sales",
    "business development": "sales",
}

SECTOR_ALIASES = {
    "tourism": "Tourism & Hospitality",
    "hospitality & tourism": "Tourism & Hospitality",
    "travel": "Tourism & Hospitality",
    "traveltech": "Tourism & Hospitality",
    "agri-food": "Agrifood",
    "food & beverage": "Agrifood",
    "agriculture": "Agrifood",
    "agritech": "Agrifood",
    "software": "Software & IT",
    "it services": "Software & IT",
    "information technology": "Software & IT",
    "development": "Software & IT",
    "retail": "Retail",
    "commerce": "Retail",
    "retail trade": "Retail",
    "e-commerce": "Retail",
    "manufacturing": "Manufacturing",
    "industry": "Manufacturing",
    "industrial production": "Manufacturing",
    "health": "Health & Wellness",
    "healthcare & wellness": "Health & Wellness",
    "wellness": "Health & Wellness",
    "healthtech": "Health & Wellness",
    "education": "Education",
    "training": "Education",
    "education & training": "Education",
    "edtech": "Education",
    "logistics": "Logistics",
    "transport & logistics": "Logistics",
    "shipping": "Logistics",
    "logistics tech": "Logistics",
    "energy": "Energy",
    "renewable energy": "Energy",
    "energy services": "Energy",
    "cleantech": "Energy",
    "design & creative": "Creative & Media",
    "writing & translation": "Creative & Media",
    "marketing": "Marketing",
    "finance & legal": "Finance & Legal",
    "fintech": "Finance & Legal",
    "data & ai": "Data & AI",
    "operations": "Operations",
}

CITY_REGIONS = {
    "athens": "Attica",
    "piraeus": "Attica",
    "patras": "Western Greece",
    "thessaloniki": "Central Macedonia",
    "heraklion": "Crete",
    "chania": "Crete",
    "ioannina": "Epirus",
    "larissa": "Thessaly",
    "volos": "Thessaly",
    "kalamata": "Peloponnese",
    "rhodes": "South Aegean",
    "corfu": "Ionian Islands",
    "kavala": "Eastern Macedonia and Thrace",
    "chios": "North Aegean",
}

LANGUAGE_CODES = {
    "greek": "el",
    "english": "en",
    "german": "de",
    "french": "fr",
    "italian": "it",
    "spanish": "es",
}

_WHITESPACE = re.compile(r"\s+")


def clean_text(value):
    if value is None:
        return ""
    return _WHITESPACE.sub(" ", str(value)).strip()


def split(value, separator):
    if not value:
        return []
    return value.split(separator)


def normalize_list(values):
    cleaned = {clean_text(v).lower() for v in values or []}
    return sorted(v for v in cleaned if v)


def normalize_skill(value):
    skill = clean_text(value).lower()
    return SKILL_ALIASES.get(skill, skill)


def normalize_skills(values):
    skills = {normalize_skill(v) for v in values or []}
    return sorted(s for s in skills if s)


def normalize_sector(value):
    sector = clean_text(value)
    if not sector:
        return None
    return SECTOR_ALIASES.get(sector.lower(), sector.title())


def region_for_city(city):
    return CITY_REGIONS.get(clean_text(city).lower())


def normalize_languages(values):
    codes = {LANGUAGE_CODES.get(clean_text(v).lower(), clean_text(v).lower()) for v in values or []}
    return sorted(c for c in codes if c)


def size_bucket(employees):
    if employees is None:
        return None
    employees = int(employees)
    if employees < 10:
        return "1-9"
    if employees < 50:
        return "10-49"
    if employees < 250:
        return "50-249"
    return "250+"


def parse_iso_datetime(value):
    if not value:
        return None
    moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def drop_empty(mapping):
    return {key: value for key, value in mapping.items() if value not in (None, "", [], {})}
