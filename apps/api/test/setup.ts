import type { InjectOptions } from "fastify";
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { type AppOptions, buildApp } from "../src/app.ts";
import type { QueryEncoder } from "../src/search/encoder.ts";
import { createVault } from "../src/security/vault.ts";
import { createEtlQueue } from "../src/sync/queue.ts";

export const PASSWORD = "correct horse battery";

type Method = "GET" | "POST" | "PUT" | "DELETE";

export async function startTestApp(options: AppOptions = {}, encoder?: QueryEncoder) {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query("BEGIN");
  const etlQueue = createEtlQueue(process.env.REDIS_URL!, process.env.REDIS_PASSWORD, `test-${randomUUID()}`);
  const vault = createVault(randomBytes(32).toString("base64url"));
  const app = await buildApp({ db, etlQueue, vault, encoder }, options);
  let lastIp = 1;

  const { rows } = await db.query(
    "INSERT INTO sources (key, name, url) VALUES ('test-api', 'Test', 'http://test') RETURNING id",
  );

  const requestWith = (defaults: Partial<InjectOptions> = {}) => async (method: Method, url: string, payload?: object) => {
    const response = await app.inject({ ...defaults, method, url, payload });
    return { status: response.statusCode, body: response.body ? response.json() : null };
  };

  return {
    app,
    db,
    etlQueue,
    vault,
    sourceId: rows[0].id as number,
    request: requestWith(),
    async signUp({ role = "user" } = {}) {
      const email = `${randomUUID()}@example.com`;
      const remoteAddress = `10.0.0.${lastIp++}`;
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email, password: PASSWORD },
        remoteAddress,
      });
      const { id } = response.json().user;
      const cookies = { "__Host-session": response.cookies.at(-1)!.value };
      if (role === "admin") await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [id]);
      return { id: id as string, email, cookies, request: requestWith({ cookies, remoteAddress }) };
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
