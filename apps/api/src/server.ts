import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { buildApp } from "./app.ts";
import { loadEncoder } from "./search/encoder.ts";
import { createVault } from "./security/vault.ts";
import { createEtlQueue } from "./sync/queue.ts";

const {
  DATABASE_URL,
  REDIS_URL = "redis://127.0.0.1:6380",
  REDIS_PASSWORD,
  APP_SECRET,
  API_HOST = "localhost",
  API_PORT = "3000",
  ENABLE_HSTS,
} = process.env;

const projectFile = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const certificate = { key: projectFile(".certs/localhost-key.pem"), cert: projectFile(".certs/localhost.pem") };
if (!existsSync(certificate.key) || !existsSync(certificate.cert)) {
  throw new Error("Λείπει το πιστοποιητικό HTTPS. Τρέξε: npm run setup");
}
const webRoot = projectFile("apps/web/dist");

const db = new pg.Pool({ connectionString: DATABASE_URL, statement_timeout: 10_000 });
const etlQueue = createEtlQueue(REDIS_URL, REDIS_PASSWORD);
const encoder = await loadEncoder();
const app = await buildApp(
  { db, etlQueue, vault: createVault(APP_SECRET), encoder },
  {
    https: { key: readFileSync(certificate.key, "utf8"), cert: readFileSync(certificate.cert, "utf8") },
    hsts: ENABLE_HSTS === "true",
    webRoot: existsSync(webRoot) ? webRoot : undefined,
    logger: { redact: ["req.headers.cookie", "req.headers.authorization"] },
  },
);

if (!encoder) app.log.warn("Λείπει το μοντέλο, η αναζήτηση γίνεται μόνο με λέξεις. Τρέξε: npm run model");

app.addHook("onClose", async () => {
  await etlQueue.close();
  await db.end();
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => app.close());
}

await app.listen({ host: API_HOST, port: Number(API_PORT) });
