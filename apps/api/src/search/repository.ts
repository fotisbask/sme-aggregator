import type { Database } from "../database.ts";
import { buildFilters, likePattern, SEARCH_TEXT, SUMMARY_COLUMNS } from "../profiles/repository.ts";
import type { FoundProfile, ProfileQuery } from "../profiles/schemas.ts";
import type { QueryEncoder } from "./encoder.ts";

const MODEL = "multilingual-e5-small";
const SEMANTIC_WEIGHT = 0.7;
const UNKNOWN_TERM_IDF = 7;
const MIN_SCORE = { offer: 0.5, need: 0.7 };
const NAME_SEARCH_LIMIT = 10;
const MAX_BY_MEANING = 100;
const NEEDS_TEXT = "array_to_string(p.skills_needed, ' ')";

const toVector = (values: number[]) => `[${values.join(",")}]`;

async function encodeQuery(db: Database, encoder: QueryEncoder | null | undefined, text: string) {
  if (!encoder) return null;
  const { rows } = await db.query<{ vector: string }>("SELECT vector::text FROM query_background WHERE model = $1", [MODEL]);
  if (!rows[0]) return null;
  const background: number[] = JSON.parse(rows[0].vector);
  const vector = await encoder(text);
  return toVector(vector.map((value, i) => value - background[i]!));
}

export async function searchProfiles(db: Database, encoder: QueryEncoder | null | undefined, query: ProfileQuery) {
  const text = query.q!.trim();
  const words = text.split(/\s+/);
  const terms = query.side === "offer" ? (text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []) : [];
  const vector = await encodeQuery(db, encoder, text);
  const { where, params } = buildFilters({ ...query, q: undefined });
  const add = (value: unknown) => `$${params.push(value)}`;

  const patterns = add(words.map(likePattern));
  const vectorParam = add(vector);
  const termsParam = add(terms);
  const minScore = add(MIN_SCORE[query.side]);
  const weight = query.side === "offer" ? SEMANTIC_WEIGHT : 1;
  const embedding = query.side === "offer" ? "e.offer" : "e.need";

  const ranked = `
    WITH query_length AS (
      SELECT sqrt(sum(coalesce(t.idf, ${UNKNOWN_TERM_IDF}) ^ 2)) AS value
      FROM unnest(${termsParam}::text[]) AS q (term) LEFT JOIN search_terms t ON t.term = q.term
    ),
    lexical AS (
      SELECT pt.profile_id, sum(pt.weight * t.idf) / (SELECT value FROM query_length) AS score
      FROM unnest(${termsParam}::text[]) AS q (term)
      JOIN search_terms t ON t.term = q.term
      JOIN profile_terms pt ON pt.term = t.term
      GROUP BY pt.profile_id
    ),
    semantic AS (
      SELECT profile_id, (score - min(score) OVER ()) / nullif(max(score) OVER () - min(score) OVER (), 0) AS score
      FROM (
        SELECT e.profile_id, -(${embedding} <#> ${vectorParam}::vector) AS score
        FROM profile_embeddings e JOIN profiles p ON p.id = e.profile_id AND p.is_active
        WHERE ${vectorParam}::text IS NOT NULL AND ${embedding} IS NOT NULL
      ) AS similarities
    ),
    scored AS (
      SELECT p.id,
        p.name ILIKE ALL (${patterns}::text[]) AS named,
        ${query.side === "offer" ? SEARCH_TEXT : NEEDS_TEXT} ILIKE ALL (${patterns}::text[]) AS worded,
        ${weight} * coalesce(semantic.score, 0) + ${1 - weight} * coalesce(lexical.score, 0) AS score
      FROM profiles p
      JOIN sources s ON s.id = p.source_id
      LEFT JOIN semantic ON semantic.profile_id = p.id
      LEFT JOIN lexical ON lexical.profile_id = p.id
      WHERE ${where}
    ),
    found AS (
      SELECT * FROM (SELECT *, row_number() OVER (ORDER BY score DESC, id) AS position FROM scored) AS ordered
      WHERE worded OR (score >= ${minScore} AND position <= ${MAX_BY_MEANING} AND (SELECT count(*) FROM scored WHERE named) NOT BETWEEN 1 AND ${NAME_SEARCH_LIMIT})
    )`;

  const count = await db.query<{ total: number }>(`${ranked} SELECT count(*)::int AS total FROM found`, params);
  const page = await db.query<FoundProfile>(
    `${ranked}
     SELECT ${SUMMARY_COLUMNS}, CASE WHEN found.worded THEN 'words' ELSE 'meaning' END AS match
     FROM found JOIN profiles p ON p.id = found.id JOIN sources s ON s.id = p.source_id
     ORDER BY found.named DESC, found.score DESC, p.name, p.id
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return { items: page.rows, total: count.rows[0]!.total };
}
