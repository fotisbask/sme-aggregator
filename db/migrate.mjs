// Εκτελεί με τη σειρά όσα αρχεία του db/migrations δεν έχουν τρέξει ακόμα.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const dir = new URL("./migrations/", import.meta.url);
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
  const { rows } = await client.query("SELECT filename FROM schema_migrations");
  const applied = new Set(rows.map((r) => r.filename));
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(new URL(file, dir), "utf8");
    // Μία transaction ανά αρχείο: ή εφαρμόζεται ολόκληρο ή καθόλου
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
      await client.query("COMMIT");
      console.log(`OK  ${file}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw new Error(`Απέτυχε το ${file}: ${err.message}`, { cause: err });
    }
  }
  console.log("Η βάση είναι ενημερωμένη.");
} finally {
  await client.end();
}
