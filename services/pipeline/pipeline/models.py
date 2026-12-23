import hashlib
import json
from dataclasses import asdict, dataclass, field
from datetime import datetime

PROFILE_TYPES = ("sme", "young_entrepreneur", "freelancer")


class InvalidProfile(ValueError):
    pass


@dataclass
class Profile:
    external_id: str
    type: str
    name: str
    profile_url: str
    description: str = ""
    sector: str | None = None
    region: str | None = None
    services: list[str] = field(default_factory=list)
    skills_offered: list[str] = field(default_factory=list)
    skills_needed: list[str] = field(default_factory=list)
    languages: list[str] = field(default_factory=list)
    keywords: list[str] = field(default_factory=list)
    company_size: str | None = None
    public_contact: dict = field(default_factory=dict)
    attributes: dict = field(default_factory=dict)
    source_updated_at: datetime | None = None

    def validate(self):
        if not self.external_id:
            raise InvalidProfile("missing external id")
        if self.type not in PROFILE_TYPES:
            raise InvalidProfile(f"unknown profile type {self.type!r}")
        if not self.name.strip():
            raise InvalidProfile("missing name")
        if not self.profile_url.startswith(("http://", "https://")):
            raise InvalidProfile(f"invalid profile url {self.profile_url!r}")
        if self.source_updated_at is not None and self.source_updated_at.tzinfo is None:
            raise InvalidProfile("source_updated_at must include a timezone")

    def content_hash(self):
        content = asdict(self)
        content.pop("source_updated_at")
        payload = json.dumps(content, sort_keys=True, ensure_ascii=False)
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()
