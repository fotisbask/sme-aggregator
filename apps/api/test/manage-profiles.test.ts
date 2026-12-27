import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startTestApp } from "./setup.ts";

const { db, sourceId, request, stop } = await startTestApp();
after(stop);

const input = {
  type: "freelancer",
  name: "Test Eleni",
  profileUrl: "https://example.com/eleni",
  skillsOffered: ["SEO", " seo ", "Sales"],
};

test("δημιουργία, αλλαγή και διαγραφή προφίλ", async () => {
  const created = await request("POST", "/profiles", input);
  assert.equal(created.status, 201);
  assert.equal(created.body.source.key, "portal");
  assert.deepEqual(created.body.skillsOffered, ["sales", "seo"]);

  const url = `/profiles/${created.body.id}`;
  const updated = await request("PUT", url, { ...input, name: "Test Eleni K.", region: "Crete" });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.name, "Test Eleni K.");
  assert.equal(updated.body.region, "Crete");

  assert.equal((await request("DELETE", url)).status, 204);
  assert.equal((await request("GET", url)).status, 404);
});

test("ελλιπή στοιχεία απορρίπτονται", async () => {
  assert.equal((await request("POST", "/profiles", { ...input, name: "  " })).status, 400);
  assert.equal((await request("POST", "/profiles", { ...input, type: "robot" })).status, 400);
  assert.equal((await request("POST", "/profiles", { ...input, profileUrl: "javascript:alert(1)" })).status, 400);
});

test("προφίλ εξωτερικής πηγής δεν αλλάζει από το API", async () => {
  const { rows } = await db.query(
    `INSERT INTO profiles (source_id, external_id, profile_url, type, name, content_hash)
     VALUES ($1, '1', 'http://test/1', 'sme', 'Test External', 'x') RETURNING id`,
    [sourceId],
  );
  const url = `/profiles/${rows[0].id}`;
  assert.equal((await request("PUT", url, input)).status, 409);
  assert.equal((await request("DELETE", url)).status, 409);
  assert.equal((await request("GET", url)).body.name, "Test External");
});
