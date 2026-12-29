import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startTestApp } from "./setup.ts";

const { db, sourceId, signUp, request: anonymous, stop } = await startTestApp();
const owner = await signUp();
const { request } = owner;
after(stop);

const input = {
  type: "freelancer",
  name: "Test Eleni",
  profileUrl: "https://example.com/eleni",
  skillsOffered: ["SEO", " seo ", "Sales"],
};

test("δημιουργία, αλλαγή και διαγραφή προφίλ", async () => {
  const created = await request("POST", "/api/profiles", input);
  assert.equal(created.status, 201);
  assert.equal(created.body.source.key, "portal");
  assert.deepEqual(created.body.skillsOffered, ["sales", "seo"]);

  const url = `/api/profiles/${created.body.id}`;
  const updated = await request("PUT", url, { ...input, name: "Test Eleni K.", region: "Crete" });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.name, "Test Eleni K.");
  assert.equal(updated.body.region, "Crete");

  assert.equal((await request("DELETE", url)).status, 204);
  assert.equal((await request("GET", url)).status, 404);
});

test("ελλιπή στοιχεία απορρίπτονται", async () => {
  assert.equal((await request("POST", "/api/profiles", { ...input, name: "  " })).status, 400);
  assert.equal((await request("POST", "/api/profiles", { ...input, type: "robot" })).status, 400);
  assert.equal((await request("POST", "/api/profiles", { ...input, profileUrl: "javascript:alert(1)" })).status, 400);
});

test("προφίλ εξωτερικής πηγής δεν αλλάζει από το API", async () => {
  const { rows } = await db.query(
    `INSERT INTO profiles (source_id, external_id, profile_url, type, name, content_hash)
     VALUES ($1, '1', 'http://test/1', 'sme', 'Test External', 'x') RETURNING id`,
    [sourceId],
  );
  const url = `/api/profiles/${rows[0].id}`;
  assert.equal((await request("PUT", url, input)).status, 409);
  assert.equal((await request("DELETE", url)).status, 409);
  assert.equal((await request("GET", url)).body.name, "Test External");
});

test("χωρίς σύνδεση δεν γράφεται τίποτα", async () => {
  const { body } = await request("POST", "/api/profiles", input);
  const url = `/api/profiles/${body.id}`;
  assert.equal((await anonymous("POST", "/api/profiles", input)).status, 401);
  assert.equal((await anonymous("PUT", url, input)).status, 401);
  assert.equal((await anonymous("DELETE", url)).status, 401);
});

test("κανείς δεν αλλάζει προφίλ άλλου, εκτός από τον διαχειριστή", async () => {
  const { body } = await request("POST", "/api/profiles", input);
  const url = `/api/profiles/${body.id}`;
  const stranger = await signUp();
  const admin = await signUp({ role: "admin" });

  assert.equal((await stranger.request("PUT", url, input)).status, 403);
  assert.equal((await stranger.request("DELETE", url)).status, 403);
  assert.equal((await stranger.request("GET", url)).body.editable, false);
  assert.equal((await request("GET", url)).body.editable, true);
  assert.equal((await admin.request("PUT", url, { ...input, name: "Fixed" })).status, 200);
});

test("ο ιδιοκτήτης δεν ορίζεται από το αίτημα και δεν διαρρέει", async () => {
  const stranger = await signUp();
  const { body } = await request("POST", "/api/profiles", { ...input, ownerId: stranger.id, owner_id: stranger.id });
  assert.equal("ownerId" in body, false);
  const mine = await request("GET", "/api/my/profiles");
  assert.ok(mine.body.some((p: { id: string }) => p.id === body.id));
  assert.deepEqual((await stranger.request("GET", "/api/my/profiles")).body, []);
});
