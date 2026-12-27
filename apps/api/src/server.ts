import pg from "pg";
import { buildApp } from "./app.ts";
import { createEtlQueue } from "./sync/queue.ts";

const { DATABASE_URL, REDIS_URL = "redis://127.0.0.1:6380", API_PORT = "3000" } = process.env;

const db = new pg.Pool({ connectionString: DATABASE_URL });
const etlQueue = createEtlQueue(REDIS_URL);
const app = await buildApp({ db, etlQueue }, { logger: true });

app.addHook("onClose", async () => {
  await etlQueue.close();
  await db.end();
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => app.close());
}

await app.listen({ host: "127.0.0.1", port: Number(API_PORT) });
