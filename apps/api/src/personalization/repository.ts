import type { Database } from "../database.ts";
import { SUMMARY_COLUMNS } from "../profiles/repository.ts";
import type { Personalization, PersonalRecommendation } from "./schemas.ts";

export async function recordView(db: Database, userId: string, profileId: string) {
  await db.query(
    `INSERT INTO profile_views AS v (user_id, profile_id)
     SELECT id, $2 FROM users WHERE id = $1 AND personalized
     ON CONFLICT (user_id, profile_id)
     DO UPDATE SET views = v.views + 1, last_viewed_at = now()
     WHERE v.last_viewed_at < now() - interval '30 minutes'`,
    [userId, profileId],
  );
}

export async function findPersonalRecommendations(db: Database, userId: string, limit: number) {
  const { rows } = await db.query<PersonalRecommendation>(
    `SELECT ${SUMMARY_COLUMNS},
       CASE WHEN source.id IS NOT NULL THEN jsonb_build_object(
         'id', source.id,
         'name', source.name,
         'saved', EXISTS (SELECT 1 FROM bookmarks b WHERE b.user_id = $1 AND b.profile_id = source.id)
       ) END AS because
     FROM current_ml_runs r
     JOIN personal_recommendations m ON m.run_id = r.run_id AND m.user_id = $1
     JOIN profiles p ON p.id = m.profile_id AND p.is_active
     JOIN sources s ON s.id = p.source_id
     LEFT JOIN profiles source ON source.id = m.because_profile_id
     WHERE r.scenario = 'personalization'
       AND NOT EXISTS (SELECT 1 FROM bookmarks b WHERE b.user_id = $1 AND b.profile_id = p.id)
       AND NOT EXISTS (SELECT 1 FROM profile_views v WHERE v.user_id = $1 AND v.profile_id = p.id)
     ORDER BY m.rank
     LIMIT $2`,
    [userId, limit],
  );
  return rows;
}

export async function findPersonalization(db: Database, userId: string) {
  const { rows } = await db.query<Personalization>(
    `SELECT personalized AS enabled,
       (SELECT count(*)::int FROM profile_views v WHERE v.user_id = u.id) AS "viewedProfiles"
     FROM users u WHERE id = $1`,
    [userId],
  );
  return rows[0]!;
}

export async function setPersonalization(db: Database, userId: string, enabled: boolean) {
  await db.query(
    `WITH cleared_views AS (DELETE FROM profile_views WHERE user_id = $1 AND NOT $2::boolean),
          cleared_results AS (DELETE FROM personal_recommendations WHERE user_id = $1 AND NOT $2::boolean)
     UPDATE users SET personalized = $2 WHERE id = $1`,
    [userId, enabled],
  );
}
