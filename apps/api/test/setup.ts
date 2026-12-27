import { randomUUID } from "node:crypto";
import pg from "pg";
import { buildApp } from "../src/app.ts";
import { createEtlQueue } from "../src/sync/queue.ts";

export async function startTestApp() {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query("BEGIN");
  const etlQueue = createEtlQueue(process.env.REDIS_URL!, `test-${randomUUID()}`);
  const app = await buildApp({ db, etlQueue });

  const { rows } = await db.query(
    "INSERT INTO sources (key, name, url) VALUES ('test-api', 'Test', 'http://test') RETURNING id",
  );

  return {
    db,
    etlQueue,
    sourceId: rows[0].id as number,
    async request(method: "GET" | "POST", url: string) {
      const response = await app.inject({ method, url });
      return { status: response.statusCode, body: response.json() };
    },
    async stop() {
      await app.close();
      await etlQueue.obliterate({ force: true });
      await etlQueue.close();
      await db.query("ROLLBACK");
      await db.end();
    },
  };
}
