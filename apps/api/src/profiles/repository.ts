import type { Database } from "../database.ts";
import type { Facets, ProfileDetails, ProfileQuery, ProfileSummary } from "./schemas.ts";

const SUMMARY_COLUMNS = `
  p.id, p.type, p.name, p.description, p.sector, p.region,
  p.skills_offered AS "skillsOffered",
  p.skills_needed AS "skillsNeeded",
  json_build_object('key', s.key, 'name', s.name, 'url', s.url) AS source`;

const DETAIL_COLUMNS = `${SUMMARY_COLUMNS},
  p.profile_url AS "profileUrl",
  p.services, p.languages, p.keywords,
  p.company_size AS "companySize",
  p.public_contact AS "publicContact",
  p.attributes,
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
  const { rows } = await db.query<ProfileDetails>(
    `SELECT ${DETAIL_COLUMNS} FROM profiles p JOIN sources s ON s.id = p.source_id WHERE p.id = $1`,
    [id],
  );
  return rows[0];
}

export async function countFacets(db: Database) {
  const { rows } = await db.query<{ facet: keyof Facets; value: string; count: number }>(`
    SELECT f.facet, f.value, count(*)::int AS count
    FROM profiles p
    JOIN sources s ON s.id = p.source_id
    CROSS JOIN LATERAL (
      VALUES ('type', p.type::text), ('sector', p.sector), ('region', p.region), ('source', s.key)
      UNION ALL
      SELECT 'skill', unnest(p.skills_offered)
    ) AS f (facet, value)
    WHERE p.is_active AND f.value IS NOT NULL
    GROUP BY f.facet, f.value
    ORDER BY count DESC, f.value`);

  const facets: Facets = { type: [], sector: [], region: [], source: [], skill: [] };
  for (const { facet, value, count } of rows) facets[facet].push({ value, count });
  return facets;
}
