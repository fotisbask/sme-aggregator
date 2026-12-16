// Ελέγχει τους κανόνες του σχήματος. Κάθε test γίνεται ROLLBACK, άρα δεν αφήνει δεδομένα.
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import pg from "pg";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
before(() => db.connect());
after(() => db.end());
beforeEach(() => db.query("BEGIN"));
afterEach(() => db.query("ROLLBACK"));

const one = async (sql, params) => (await db.query(sql, params)).rows[0];

const addSource = async () =>
  (await one(
    "INSERT INTO sources (key, name, url) VALUES ('test-source', 'Test', 'http://test') RETURNING id",
  )).id;

const upsertProfile = async (sourceId, externalId, name) =>
  (await one(
    `INSERT INTO profiles (source_id, external_id, profile_url, type, name, content_hash)
     VALUES ($1, $2, 'http://test/p', 'sme', $3, md5($3))
     ON CONFLICT (source_id, external_id)
     DO UPDATE SET name = EXCLUDED.name, content_hash = EXCLUDED.content_hash
     RETURNING id`,
    [sourceId, externalId, name],
  )).id;

const addRun = async (status, finishedAt) =>
  (await one(
    "INSERT INTO ml_runs (scenario, status, finished_at) VALUES ('similarity', $1, $2) RETURNING id",
    [status, finishedAt],
  )).id;

test("δεύτερο import του ίδιου προφίλ το ενημερώνει, δεν το διπλασιάζει", async () => {
  const source = await addSource();
  const first = await upsertProfile(source, "42", "Παλιό όνομα");
  const second = await upsertProfile(source, "42", "Νέο όνομα");
  assert.equal(second, first);
  const { rows } = await db.query("SELECT name FROM profiles WHERE source_id = $1", [source]);
  assert.deepEqual(rows, [{ name: "Νέο όνομα" }]);
});

test("προφίλ με κενό όνομα απορρίπτεται", async () => {
  const source = await addSource();
  await assert.rejects(upsertProfile(source, "1", "  "), { code: "23514" });
});

test("ένα προφίλ δεν προτείνεται στον εαυτό του", async () => {
  const profile = await upsertProfile(await addSource(), "1", "Α");
  const run = await addRun("running", null);
  await assert.rejects(
    db.query("INSERT INTO potential_partners VALUES ($1, $2, 1, $2, 0.9)", [run, profile]),
    { code: "23514" },
  );
});

test("το API βλέπει την τελευταία επιτυχημένη εκτέλεση, όχι αποτυχημένη ή σε εξέλιξη", async () => {
  // Μελλοντικές ημερομηνίες, για να μην επηρεάζουν πραγματικά runs της βάσης
  await addRun("succeeded", "2999-01-01");
  const latest = await addRun("succeeded", "2999-01-02");
  await addRun("failed", "2999-01-03");
  await addRun("running", null);
  const row = await one("SELECT run_id FROM current_ml_runs WHERE scenario = 'similarity'");
  assert.equal(row.run_id, latest);
});

test("η διαγραφή ενός run σβήνει και τα αποτελέσματά του", async () => {
  const source = await addSource();
  const a = await upsertProfile(source, "1", "Α");
  const b = await upsertProfile(source, "2", "Β");
  const run = await addRun("running", null);
  await db.query("INSERT INTO similar_profiles VALUES ($1, $2, 1, $3, 0.8)", [run, a, b]);
  await db.query("DELETE FROM ml_runs WHERE id = $1", [run]);
  const row = await one("SELECT count(*)::int AS n FROM similar_profiles WHERE run_id = $1", [run]);
  assert.equal(row.n, 0);
});
