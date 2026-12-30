import { type Static, Type } from "typebox";
import type { Database } from "../database.ts";

const Timing = {
  ms: Type.Number({ description: "Διάμεσος χρόνος ανά ερώτημα" }),
  p95_ms: Type.Number(),
  candidates: Type.Integer({ description: "Πόσα διανύσματα συγκρίθηκαν κατά μέσο όρο" }),
  memory_mb: Type.Optional(Type.Number({ description: "Μνήμη που χρειάζεται το ευρετήριο" })),
};

export const Benchmark = Type.Object({
  finishedAt: Type.Unsafe<Date>({ type: "string", format: "date-time" }),
  params: Type.Object({
    size: Type.Integer(),
    queries: Type.Integer(),
    k: Type.Integer(),
    dimensions: Type.Integer(),
  }),
  exact: Type.Object(Timing),
  methods: Type.Array(
    Type.Object({
      method: Type.String(),
      settings: Type.Record(Type.String(), Type.Integer()),
      recall: Type.Number(),
      speedup: Type.Number(),
      ...Timing,
    }),
  ),
});

export type Benchmark = Static<typeof Benchmark>;

export async function findBenchmark(db: Database) {
  const { rows } = await db.query<Benchmark>(`
    SELECT r.finished_at AS "finishedAt", m.params, m.metrics->'exact' AS exact, m.metrics->'methods' AS methods
    FROM current_ml_runs r
    JOIN ml_runs m ON m.id = r.run_id
    WHERE r.scenario = 'benchmark'`);
  return rows[0];
}
