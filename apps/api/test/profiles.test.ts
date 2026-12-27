import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import pg from "pg";
import { buildApp } from "../src/app.ts";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const app = await buildApp(db);
const ids: Record<string, string> = {};

const samples = [
  { key: "hotel", type: "sme", name: "Test Hotel", sector: "Tourism", offers: ["hospitality"], needs: ["seo"], active: true },
  { key: "maria", type: "freelancer", name: "Test Maria", sector: "Marketing", offers: ["seo", "sales"], needs: [], active: true },
  { key: "nikos", type: "freelancer", name: "Test Nikos 100%", sector: "Marketing", offers: ["seo"], needs: [], active: true },
  { key: "closed", type: "sme", name: "Test Closed", sector: "Retail", offers: ["sales"], needs: [], active: false },
];

before(async () => {
  await db.connect();
  await db.query("BEGIN");
  const source = await db.query(
    "INSERT INTO sources (key, name, url) VALUES ('test-api', 'Test', 'http://test') RETURNING id",
  );
  for (const s of samples) {
    const { rows } = await db.query(
      `INSERT INTO profiles (source_id, external_id, profile_url, type, name, sector, skills_offered, skills_needed, is_active, content_hash)
       VALUES ($1, $2, 'http://test/p', $3, $4, $5, $6, $7, $8, 'x') RETURNING id`,
      [source.rows[0].id, s.key, s.type, s.name, s.sector, s.offers, s.needs, s.active],
    );
    ids[s.key] = rows[0].id;
  }
});

after(async () => {
  await db.query("ROLLBACK");
  await app.close();
  await db.end();
});

const get = async (url: string) => {
  const response = await app.inject(url);
  return { status: response.statusCode, body: response.json() };
};
const search = async (filters: string) => {
  const { status, body } = await get(`/profiles?source=test-api&${filters}`);
  assert.equal(status, 200);
  return body.items.map((item: { name: string }) => item.name);
};

test("η λίστα δείχνει μόνο ενεργά προφίλ", async () => {
  assert.deepEqual(await search(""), ["Test Hotel", "Test Maria", "Test Nikos 100%"]);
});

test("η αναζήτηση βρίσκει λέξεις σε όνομα και δεξιότητες", async () => {
  assert.deepEqual(await search("q=MARIA"), ["Test Maria"]);
  assert.deepEqual(await search("q=test%20hospitality"), ["Test Hotel"]);
});

test("το % στην αναζήτηση είναι απλός χαρακτήρας", async () => {
  assert.deepEqual(await search("q=%25"), ["Test Nikos 100%"]);
});

test("τα φίλτρα συνδυάζονται", async () => {
  assert.deepEqual(await search("type=freelancer&skill=SEO&skill=sales"), ["Test Maria"]);
  assert.deepEqual(await search("type=sme&type=freelancer&sector=Marketing"), ["Test Maria", "Test Nikos 100%"]);
});

test("η σελιδοποίηση κρατά το συνολικό πλήθος", async () => {
  const { body } = await get("/profiles?source=test-api&pageSize=2&page=2");
  assert.equal(body.total, 3);
  assert.deepEqual(body.items.map((item: { name: string }) => item.name), ["Test Nikos 100%"]);
});

test("οι λεπτομέρειες έχουν πηγή και αρχικό link", async () => {
  const { status, body } = await get(`/profiles/${ids.hotel}`);
  assert.equal(status, 200);
  assert.deepEqual(body.source, { key: "test-api", name: "Test", url: "http://test" });
  assert.equal(body.profileUrl, "http://test/p");
  assert.deepEqual(body.skillsNeeded, ["seo"]);
});

test("λάθος αιτήματα δίνουν 400 και άγνωστο προφίλ 404", async () => {
  assert.equal((await get("/profiles?pageSize=1000")).status, 400);
  assert.equal((await get("/profiles?type=robot")).status, 400);
  assert.equal((await get("/profiles/123")).status, 400);
  assert.equal((await get("/profiles/00000000-0000-4000-8000-000000000000")).status, 404);
});

test("τα facets μετρούν μόνο ενεργά προφίλ", async () => {
  const { body } = await get("/profiles/facets");
  assert.deepEqual(body.source.find((s: { value: string }) => s.value === "test-api"), { value: "test-api", count: 3 });
});

test("το Swagger περιγράφει τα endpoints", async () => {
  const { body } = await get("/docs/json");
  assert.deepEqual(Object.keys(body.paths), ["/profiles", "/profiles/facets", "/profiles/{id}"]);
});
