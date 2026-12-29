import { randomUUID } from "node:crypto";
import type { Database } from "../database.ts";
import type { Facets, ProfileDetails, ProfileInput, ProfileQuery, ProfileSummary } from "./schemas.ts";

export const PORTAL_SOURCE = "portal";

export const SUMMARY_COLUMNS = `
  p.id, p.type, p.name, p.description, p.sector, p.region,
  p.skills_offered AS "skillsOffered",
  p.skills_needed AS "skillsNeeded",
  json_build_object('key', s.key, 'name', s.name, 'url', s.url) AS source`;

export type StoredProfile = Omit<ProfileDetails, "editable"> & { ownerId: string | null };

const DETAIL_COLUMNS = `${SUMMARY_COLUMNS},
  p.profile_url AS "profileUrl",
  p.services, p.languages, p.keywords,
  p.company_size AS "companySize",
  p.public_contact AS "publicContact",
  p.attributes,
  (
    SELECT json_build_object('id', c.cluster_id, 'label', c.label)
    FROM current_ml_runs r
    JOIN cluster_assignments a ON a.run_id = r.run_id AND a.profile_id = p.id
    JOIN clusters c ON c.run_id = a.run_id AND c.cluster_id = a.cluster_id
    WHERE r.scenario = 'clustering'
  ) AS cluster,
  p.owner_id AS "ownerId",
  p.is_active AS "isActive",
  p.source_updated_at AS "sourceUpdatedAt",
  p.updated_at AS "updatedAt"`;

const SEARCH_TEXT = `concat_ws(' ', p.name, p.description, p.sector,
  array_to_string(p.services, ' '), array_to_string(p.skills_offered, ' '), array_to_string(p.keywords, ' '))`;

function likePattern(word: string) {
  return `%${word.replace(/[\\%_]/g, "\\$&")}%`;
}

function buildFilters(query: ProfileQuery) {
  const conditions = ["p.is_active"];
  const params: unknown[] = [];
  const add = (condition: (placeholder: string) => string, value: unknown) => {
    params.push(value);
    conditions.push(condition(`$${params.length}`));
  };

  for (const word of query.q?.trim().split(/\s+/).filter(Boolean) ?? []) {
    add((p) => `${SEARCH_TEXT} ILIKE ${p}`, likePattern(word));
  }
  if (query.type?.length) add((p) => `p.type = ANY(${p}::profile_type[])`, query.type);
  if (query.sector?.length) add((p) => `p.sector = ANY(${p})`, query.sector);
  if (query.region?.length) add((p) => `p.region = ANY(${p})`, query.region);
  if (query.source?.length) add((p) => `s.key = ANY(${p})`, query.source);
  if (query.cluster?.length) {
    add(
      (p) => `EXISTS (
        SELECT 1 FROM current_ml_runs r JOIN cluster_assignments a ON a.run_id = r.run_id
        WHERE r.scenario = 'clustering' AND a.profile_id = p.id AND a.cluster_id = ANY(${p}::int[])
      )`,
      query.cluster,
    );
  }
  if (query.skill?.length) add((p) => `p.skills_offered @> ${p}::text[]`, query.skill.map((v) => v.toLowerCase()));

  return { where: conditions.join(" AND "), params };
}

export async function findProfiles(db: Database, query: ProfileQuery) {
  const { where, params } = buildFilters(query);
  const from = `FROM profiles p JOIN sources s ON s.id = p.source_id WHERE ${where}`;

  const count = await db.query<{ total: number }>(`SELECT count(*)::int AS total ${from}`, params);
  const page = await db.query<ProfileSummary>(
    `SELECT ${SUMMARY_COLUMNS} ${from}
     ORDER BY p.name, p.id
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return { items: page.rows, total: count.rows[0].total };
}

export async function findProfileById(db: Database, id: string) {
  const { rows } = await db.query<StoredProfile>(
    `SELECT ${DETAIL_COLUMNS} FROM profiles p JOIN sources s ON s.id = p.source_id WHERE p.id = $1`,
    [id],
  );
  return rows[0];
}

export async function findProfilesByOwner(db: Database, ownerId: string) {
  const { rows } = await db.query<ProfileSummary>(
    `SELECT ${SUMMARY_COLUMNS} FROM profiles p JOIN sources s ON s.id = p.source_id
     WHERE p.owner_id = $1 ORDER BY p.created_at DESC, p.id`,
    [ownerId],
  );
  return rows;
}

export async function countFacets(db: Database) {
  const { rows } = await db.query<{ facet: keyof Facets; value: string; label: string; count: number }>(`
    SELECT f.facet, f.value, f.label, count(*)::int AS count
    FROM profiles p
    JOIN sources s ON s.id = p.source_id
    CROSS JOIN LATERAL (
      VALUES ('type', p.type::text, p.type::text), ('sector', p.sector, p.sector),
             ('region', p.region, p.region), ('source', s.key, s.name)
      UNION ALL
      SELECT 'skill', skill, skill FROM unnest(p.skills_offered) AS skill
      UNION ALL
      SELECT 'need', skill, skill FROM unnest(p.skills_needed) AS skill
    ) AS f (facet, value, label)
    WHERE p.is_active AND f.value IS NOT NULL
    GROUP BY f.facet, f.value, f.label
    ORDER BY count DESC, f.value`);

  const facets: Facets = { type: [], sector: [], region: [], source: [], skill: [], need: [] };
  for (const { facet, ...value } of rows) facets[facet].push(value);
  return facets;
}

function normalizeList(values: string[] = []) {
  return [...new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean))].sort();
}

function inputValues(input: ProfileInput) {
  return [
    input.type,
    input.name.trim(),
    input.profileUrl,
    input.description ?? "",
    input.sector ?? null,
    input.region ?? null,
    normalizeList(input.services),
    normalizeList(input.skillsOffered),
    normalizeList(input.skillsNeeded),
  ];
}

export async function createProfile(db: Database, ownerId: string, input: ProfileInput) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO profiles (
       id, external_id, source_id, owner_id, content_hash, source_updated_at,
       type, name, profile_url, description, sector, region, services, skills_offered, skills_needed
     )
     VALUES ($1::uuid, $1::uuid::text, (SELECT id FROM sources WHERE key = $2), $3, '', now(), $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [id, PORTAL_SOURCE, ownerId, ...inputValues(input)],
  );
  return id;
}

export async function updateProfile(db: Database, id: string, input: ProfileInput) {
  await db.query(
    `UPDATE profiles SET
       type = $2, name = $3, profile_url = $4, description = $5, sector = $6, region = $7,
       services = $8, skills_offered = $9, skills_needed = $10,
       source_updated_at = now(), updated_at = now()
     WHERE id = $1`,
    [id, ...inputValues(input)],
  );
}

export async function deleteProfile(db: Database, id: string) {
  await db.query("DELETE FROM profiles WHERE id = $1", [id]);
}
