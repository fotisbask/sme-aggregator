import type { Database } from "../database.ts";
import { SUMMARY_COLUMNS } from "../profiles/repository.ts";
import type { ProfileSummary } from "../profiles/schemas.ts";
import type { Cluster, Match, Partner, SimilarProfile } from "./schemas.ts";

export async function findSimilar(db: Database, profileId: string, limit: number) {
  const { rows } = await db.query<SimilarProfile>(
    `SELECT ${SUMMARY_COLUMNS}, m.rank, m.score
     FROM current_ml_runs r
     JOIN similar_profiles m ON m.run_id = r.run_id
     JOIN profiles p ON p.id = m.similar_profile_id AND p.is_active
     JOIN sources s ON s.id = p.source_id
     WHERE r.scenario = 'similarity' AND m.profile_id = $1
     ORDER BY m.rank
     LIMIT $2`,
    [profileId, limit],
  );
  return rows;
}

export async function findPartners(db: Database, profileId: string, limit: number) {
  const { rows } = await db.query<Partner>(
    `SELECT ${SUMMARY_COLUMNS}, m.rank, m.score,
       m.partner_offers AS "partnerOffers", m.partner_needs AS "partnerNeeds"
     FROM current_ml_runs r
     JOIN potential_partners m ON m.run_id = r.run_id
     JOIN profiles p ON p.id = m.partner_id AND p.is_active
     JOIN sources s ON s.id = p.source_id
     WHERE r.scenario = 'matchmaking' AND m.profile_id = $1
     ORDER BY m.rank
     LIMIT $2`,
    [profileId, limit],
  );
  return rows;
}

export async function findBestMatches(db: Database, limit: number): Promise<Match[]> {
  const { rows: pairs } = await db.query<Omit<Match, "first" | "second"> & { firstId: string; secondId: string }>(
    `SELECT * FROM (
       SELECT DISTINCT ON (a.sector)
         m.profile_id AS "firstId", m.partner_id AS "secondId", m.score,
         m.partner_offers AS "secondOffers", m.partner_needs AS "firstOffers"
       FROM current_ml_runs r
       JOIN potential_partners m ON m.run_id = r.run_id
       JOIN profiles a ON a.id = m.profile_id AND a.is_active AND a.type = 'sme'
       JOIN profiles b ON b.id = m.partner_id AND b.is_active AND b.type <> 'sme'
       WHERE r.scenario = 'matchmaking' AND m.partner_offers <> '{}' AND m.partner_needs <> '{}'
       ORDER BY a.sector, m.score DESC, m.profile_id
     ) best
     ORDER BY score DESC
     LIMIT $1`,
    [limit],
  );
  const ids = pairs.flatMap((pair) => [pair.firstId, pair.secondId]);
  const { rows: profiles } = await db.query<ProfileSummary>(
    `SELECT ${SUMMARY_COLUMNS} FROM profiles p JOIN sources s ON s.id = p.source_id WHERE p.id = ANY($1::uuid[])`,
    [ids],
  );
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  return pairs.map(({ firstId, secondId, ...match }) => ({
    ...match,
    first: byId.get(firstId)!,
    second: byId.get(secondId)!,
  }));
}

export async function listClusters(db: Database) {
  const { rows } = await db.query<Cluster>(`
    SELECT c.cluster_id AS id, c.label, c.top_terms AS "topTerms", count(p.id)::int AS profiles
    FROM current_ml_runs r
    JOIN clusters c ON c.run_id = r.run_id
    LEFT JOIN cluster_assignments a ON a.run_id = c.run_id AND a.cluster_id = c.cluster_id
    LEFT JOIN profiles p ON p.id = a.profile_id AND p.is_active
    WHERE r.scenario = 'clustering'
    GROUP BY c.cluster_id, c.label, c.top_terms
    ORDER BY profiles DESC, c.cluster_id`);
  return rows;
}
