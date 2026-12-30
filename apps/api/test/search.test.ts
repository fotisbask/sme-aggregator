import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startTestApp } from "./setup.ts";

const unit = (axis: number) => Array.from({ length: 384 }, (_, i) => (i === axis ? 1 : 0));
const meanings: Record<string, number[]> = { "φτιάξε μου e-shop": unit(0), ξενοδοχείο: unit(1) };
const encoder = async (text: string) => meanings[text] ?? unit(5);

const { db, sourceId, request, stop } = await startTestApp({}, encoder);

const samples = [
  { name: "Test Coder", offers: ["web development"], needs: ["hospitality"], offer: unit(0), need: unit(1) },
  { name: "Test Resort", offers: ["hospitality"], needs: ["web development"], offer: unit(1), need: unit(0) },
  { name: "Test Unindexed", offers: ["web development"], needs: [], offer: null, need: null },
];

before(async () => {
  await db.query("UPDATE profiles SET is_active = false");
  await db.query("DELETE FROM query_background");
  await db.query("INSERT INTO query_background VALUES ('multilingual-e5-small', $1)", [JSON.stringify(Array(384).fill(0))]);
  for (const { name, offers, needs, offer, need } of samples) {
    const { rows } = await db.query(
      `INSERT INTO profiles (source_id, external_id, profile_url, type, name, skills_offered, skills_needed, content_hash)
       VALUES ($1, $2, 'http://test/p', 'sme', $2, $3, $4, 'x') RETURNING id`,
      [sourceId, name, offers, needs],
    );
    if (offer) {
      await db.query("INSERT INTO profile_embeddings VALUES ($1, 'x', $2, $3)", [
        rows[0].id,
        JSON.stringify(offer),
        JSON.stringify(need),
      ]);
    }
  }
});

after(stop);

const search = async (query: Record<string, string>) => {
  const { status, body } = await request("GET", `/api/profiles?${new URLSearchParams(query)}`);
  assert.equal(status, 200);
  assert.equal(body.total, body.items.length);
  return body.items.map(({ name, match }: { name: string; match: string }) => `${name}: ${match}`);
};

test("βρίσκει με το νόημα όταν οι λέξεις δεν υπάρχουν", async () => {
  assert.deepEqual(await search({ q: "φτιάξε μου e-shop" }), ["Test Coder: meaning"]);
});

test("βρίσκει ποιος χρειάζεται κάτι, όχι ποιος το προσφέρει", async () => {
  assert.deepEqual(await search({ q: "φτιάξε μου e-shop", side: "need" }), ["Test Resort: meaning"]);
  assert.deepEqual(await search({ q: "hospitality", side: "need" }), ["Test Coder: words"]);
});

test("οι λέξεις βρίσκουν και προφίλ που δεν έχουν ακόμη διάνυσμα", async () => {
  assert.ok((await search({ q: "web development" })).includes("Test Unindexed: words"));
});

test("η αναζήτηση ονόματος δεν γεμίζει με παρόμοια", async () => {
  assert.deepEqual(await search({ q: "resort" }), ["Test Resort: words"]);
});

test("τα φίλτρα ισχύουν και στην αναζήτηση με νόημα", async () => {
  assert.deepEqual(await search({ q: "φτιάξε μου e-shop", type: "freelancer" }), []);
  assert.deepEqual(await search({ q: "φτιάξε μου e-shop", skill: "web development" }), ["Test Coder: meaning"]);
});

test("ειδικοί χαρακτήρες και λάθος τιμές δεν σπάνε την αναζήτηση", async () => {
  for (const q of ["%", "'; DROP TABLE profiles; --", "\\", "\u0000x"]) {
    const { status } = await request("GET", `/api/profiles?${new URLSearchParams({ q })}`);
    assert.ok(status < 500, `${JSON.stringify(q)}: ${status}`);
  }
  assert.equal((await request("GET", "/api/profiles?q=x&side=other")).status, 400);
});

test("χωρίς ευρετήριο νοήματος η αναζήτηση γίνεται μόνο με λέξεις", async () => {
  await db.query("DELETE FROM query_background");
  assert.deepEqual(await search({ q: "φτιάξε μου e-shop" }), []);
  assert.deepEqual(await search({ q: "hospitality" }), ["Test Resort: words"]);
});
