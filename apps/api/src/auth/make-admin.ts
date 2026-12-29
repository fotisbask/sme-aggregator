import pg from "pg";
import { createVault } from "../security/vault.ts";
import { makeAdmin } from "./repository.ts";

const email = process.argv[2];
if (!email) {
  console.error("Χρήση: npm run admin -- email@example.com");
  process.exit(1);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const found = await makeAdmin(db, createVault(process.env.APP_SECRET).emailIndex(email));
await db.end();
console.log(found ? `Ο λογαριασμός ${email} είναι πλέον διαχειριστής.` : "Δεν υπάρχει λογαριασμός με αυτό το email.");
process.exitCode = found ? 0 : 1;
