import pg from "pg";
import { buildApp } from "./app.ts";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const app = await buildApp(pool, { logger: true });
app.addHook("onClose", () => pool.end());

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => app.close());
}

await app.listen({ host: "127.0.0.1", port: Number(process.env.API_PORT ?? 3000) });
