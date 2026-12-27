import type { Database } from "../database.ts";
import type { Source } from "./schemas.ts";

export async function listSources(db: Database) {
  const { rows } = await db.query<Source>(`
    SELECT s.key, s.name, s.url, s.enabled,
      (SELECT count(*)::int FROM profiles p WHERE p.source_id = s.id AND p.is_active) AS profiles,
      (
        SELECT json_build_object(
          'mode', r.mode, 'status', r.status,
          'startedAt', r.started_at, 'finishedAt', r.finished_at,
          'inserted', r.inserted, 'updated', r.updated, 'unchanged', r.unchanged,
          'rejected', r.rejected, 'deactivated', r.deactivated, 'error', r.error
        )
        FROM sync_runs r WHERE r.source_id = s.id
        ORDER BY r.started_at DESC, r.id DESC LIMIT 1
      ) AS "lastRun"
    FROM sources s
    ORDER BY s.key`);
  return rows;
}

export async function sourceIsEnabled(db: Database, key: string) {
  const { rows } = await db.query("SELECT 1 FROM sources WHERE key = $1 AND enabled", [key]);
  return rows.length > 0;
}
