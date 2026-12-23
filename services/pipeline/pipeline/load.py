from psycopg.types.json import Jsonb

UPSERT_PROFILE = """
INSERT INTO profiles (
  source_id, external_id, profile_url, type, name, description, sector, region,
  services, skills_offered, skills_needed, languages, keywords, company_size,
  public_contact, attributes, content_hash, source_updated_at
)
VALUES (
  %(source_id)s, %(external_id)s, %(profile_url)s, %(type)s, %(name)s, %(description)s, %(sector)s, %(region)s,
  %(services)s, %(skills_offered)s, %(skills_needed)s, %(languages)s, %(keywords)s, %(company_size)s,
  %(public_contact)s, %(attributes)s, %(content_hash)s, %(source_updated_at)s
)
ON CONFLICT (source_id, external_id) DO UPDATE SET
  profile_url = EXCLUDED.profile_url,
  type = EXCLUDED.type,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  sector = EXCLUDED.sector,
  region = EXCLUDED.region,
  services = EXCLUDED.services,
  skills_offered = EXCLUDED.skills_offered,
  skills_needed = EXCLUDED.skills_needed,
  languages = EXCLUDED.languages,
  keywords = EXCLUDED.keywords,
  company_size = EXCLUDED.company_size,
  public_contact = EXCLUDED.public_contact,
  attributes = EXCLUDED.attributes,
  content_hash = EXCLUDED.content_hash,
  source_updated_at = EXCLUDED.source_updated_at,
  is_active = true,
  updated_at = now()
WHERE profiles.content_hash IS DISTINCT FROM EXCLUDED.content_hash
   OR NOT profiles.is_active
RETURNING (xmax = 0) AS inserted
"""


def ensure_source(conn, connector):
    row = conn.execute(
        """
        INSERT INTO sources (key, name, url) VALUES (%s, %s, %s)
        ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, url = EXCLUDED.url
        RETURNING id, enabled
        """,
        (connector.key, connector.name, connector.url),
    ).fetchone()
    return row[0], row[1]


def last_watermark(conn, source_id):
    row = conn.execute(
        """
        SELECT watermark FROM sync_runs
        WHERE source_id = %s AND status = 'succeeded' AND watermark IS NOT NULL
        ORDER BY started_at DESC, id DESC
        LIMIT 1
        """,
        (source_id,),
    ).fetchone()
    return row[0] if row else None


def start_run(conn, source_id, mode):
    return conn.execute(
        "INSERT INTO sync_runs (source_id, mode) VALUES (%s, %s) RETURNING id",
        (source_id, mode),
    ).fetchone()[0]


def finish_run(conn, run_id, status, stats, watermark=None, error=None):
    conn.execute(
        """
        UPDATE sync_runs
        SET status = %s, finished_at = now(), inserted = %s, updated = %s, unchanged = %s,
            rejected = %s, deactivated = %s, watermark = %s, error = %s
        WHERE id = %s
        """,
        (
            status,
            stats["inserted"],
            stats["updated"],
            stats["unchanged"],
            stats["rejected"],
            stats["deactivated"],
            watermark,
            error,
            run_id,
        ),
    )


def upsert_profile(conn, source_id, profile):
    params = {
        **profile.__dict__,
        "source_id": source_id,
        "public_contact": Jsonb(profile.public_contact),
        "attributes": Jsonb(profile.attributes),
        "content_hash": profile.content_hash(),
    }
    row = conn.execute(UPSERT_PROFILE, params).fetchone()
    if row is None:
        return "unchanged"
    return "inserted" if row[0] else "updated"


def deactivate_missing(conn, source_id, seen_ids):
    cursor = conn.execute(
        """
        UPDATE profiles SET is_active = false, updated_at = now()
        WHERE source_id = %s AND is_active AND NOT (external_id = ANY(%s))
        """,
        (source_id, list(seen_ids)),
    )
    return cursor.rowcount
