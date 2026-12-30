import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startTestApp } from "./setup.ts";

const { db, sourceId, request, stop } = await startTestApp();
const ids: string[] = [];

const addRun = async (scenario: string, finishedAt: string) => {
  const { rows } = await db.query(
    "INSERT INTO ml_runs (scenario, status, finished_at) VALUES ($1, 'succeeded', $2) RETURNING id",
    [scenario, finishedAt],
  );
  return rows[0].id;
};

before(async () => {
  for (const name of ["Hotel", "Maria", "Nikos"]) {
    const { rows } = await db.query(
      `INSERT INTO profiles (source_id, external_id, profile_url, type, name, content_hash)
       VALUES ($1, $2, 'http://test/p', 'sme', $2, 'x') RETURNING id`,
      [sourceId, name],
    );
    ids.push(rows[0].id);
  }
});
after(stop);

const names = (items: { name: string }[]) => items.map((item) => item.name);

test("χωρίς αποτελέσματα Spark η λίστα είναι άδεια", async () => {
  const { status, body } = await request("GET", `/api/profiles/${ids[0]}/similar`);
  assert.equal(status, 200);
  assert.deepEqual(body, []);
});

test("τα παρόμοια προφίλ έρχονται από το τελευταίο run, με σειρά κατάταξης", async () => {
  const old = await addRun("similarity", "2999-01-01");
  const latest = await addRun("similarity", "2999-01-02");
  await db.query("INSERT INTO similar_profiles VALUES ($1, $2, 1, $3, 0.1)", [old, ids[0], ids[1]]);
  await db.query("INSERT INTO similar_profiles VALUES ($1, $2, 2, $3, 0.5), ($1, $2, 1, $4, 0.9)", [latest, ...ids]);

  const { body } = await request("GET", `/api/profiles/${ids[0]}/similar`);
  assert.deepEqual(names(body), ["Nikos", "Maria"]);
  assert.equal(body[0].score, 0.9);
  assert.deepEqual(names((await request("GET", `/api/profiles/${ids[0]}/similar?limit=1`)).body), ["Nikos"]);
});

test("οι συνεργάτες εξηγούν γιατί ταιριάζουν", async () => {
  const run = await addRun("matchmaking", "2999-01-01");
  await db.query("INSERT INTO potential_partners VALUES ($1, $2, 1, $3, 0.8, '{seo}', '{hospitality}')", [
    run,
    ids[0],
    ids[1],
  ]);
  const { body } = await request("GET", `/api/profiles/${ids[0]}/partners`);
  assert.deepEqual(names(body), ["Maria"]);
  assert.deepEqual(body[0].partnerOffers, ["seo"]);
  assert.deepEqual(body[0].partnerNeeds, ["hospitality"]);
});

test("η ομάδα φαίνεται στη λίστα ομάδων και στο προφίλ", async () => {
  const run = await addRun("clustering", "2999-01-01");
  await db.query("INSERT INTO clusters VALUES ($1, 0, 'Τουρισμός', '{hotel,tours}')", [run]);
  await db.query("INSERT INTO cluster_assignments VALUES ($1, $2, 0), ($1, $3, 0)", [run, ids[0], ids[1]]);

  assert.deepEqual((await request("GET", "/api/clusters")).body, [
    { id: 0, label: "Τουρισμός", topTerms: ["hotel", "tours"], profiles: 2 },
  ]);
  assert.deepEqual((await request("GET", `/api/profiles/${ids[0]}`)).body.cluster, { id: 0, label: "Τουρισμός" });
  assert.equal((await request("GET", `/api/profiles/${ids[2]}`)).body.cluster, null);

  const inCluster = await request("GET", "/api/profiles?source=test-api&cluster=0");
  assert.deepEqual(names(inCluster.body.items), ["Hotel", "Maria"]);
  assert.equal((await request("GET", "/api/profiles?source=test-api&cluster=1")).body.total, 0);
  assert.equal((await request("GET", "/api/profiles?cluster=abc")).status, 400);
});

test("άγνωστο προφίλ δίνει 404", async () => {
  assert.equal((await request("GET", "/api/profiles/00000000-0000-4000-8000-000000000000/partners")).status, 404);
});

test("τα καλύτερα ταιριάσματα είναι αμοιβαία και εξηγούνται", async () => {
  await db.query("UPDATE profiles SET type = 'freelancer', sector = 'Test' WHERE id = $1", [ids[1]]);
  await db.query("UPDATE profiles SET sector = 'Test' WHERE id = $1", [ids[0]]);
  const { status, body } = await request("GET", "/api/matches/best");
  assert.equal(status, 200);
  const [match] = body;
  assert.equal(match.first.name, "Hotel");
  assert.equal(match.second.name, "Maria");
  assert.deepEqual(match.secondOffers, ["seo"]);
  assert.deepEqual(match.firstOffers, ["hospitality"]);
});

test("το πείραμα αναζήτησης δίνει 404 πριν τρέξει και μετά τις μετρήσεις του", async () => {
  await db.query("DELETE FROM ml_runs WHERE scenario = 'benchmark'");
  assert.equal((await request("GET", "/api/search-benchmark")).status, 404);

  const timing = { ms: 1.5, p95_ms: 2, candidates: 100, memory_mb: 307 };
  const params = { size: 1_200_000, queries: 500, k: 10, dimensions: 64, seed: 1 };
  const methods = [{ method: "lsh", settings: { tables: 4, probes: 2 }, recall: 0.9, speedup: 20, ...timing }];
  await db.query(
    "INSERT INTO ml_runs (scenario, status, finished_at, params, metrics) VALUES ('benchmark', 'succeeded', '2999-01-01', $1, $2)",
    [params, { exact: timing, methods, build_seconds: {} }],
  );
  const { status, body } = await request("GET", "/api/search-benchmark");
  assert.equal(status, 200);
  assert.equal(body.params.size, 1_200_000);
  assert.deepEqual(body.exact, timing);
  assert.deepEqual(body.methods, methods);
});
