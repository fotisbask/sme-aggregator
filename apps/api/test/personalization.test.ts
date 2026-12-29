import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startTestApp } from "./setup.ts";

const { db, sourceId, request, signUp, stop } = await startTestApp();
const ids: string[] = [];
let run: number;

before(async () => {
  for (const name of ["Hotel", "Resort", "Developer"]) {
    const { rows } = await db.query(
      `INSERT INTO profiles (source_id, external_id, profile_url, type, name, content_hash)
       VALUES ($1, $2, 'http://test/p', 'sme', $2, 'x') RETURNING id`,
      [sourceId, name],
    );
    ids.push(rows[0].id);
  }
  const { rows } = await db.query(
    "INSERT INTO ml_runs (scenario, status, finished_at) VALUES ('personalization', 'succeeded', '2999-01-01') RETURNING id",
  );
  run = rows[0].id;
});
after(stop);

const recommend = (userId: string, rank: number, profileId: string, because: string | null) =>
  db.query("INSERT INTO personal_recommendations VALUES ($1, $2, $3, $4, 0.5, $5)", [run, userId, rank, profileId, because]);
const viewsOf = async (userId: string) =>
  (await db.query("SELECT views FROM profile_views WHERE user_id = $1", [userId])).rows;

test("χωρίς σύνδεση δεν υπάρχει ιστορικό ούτε προτάσεις", async () => {
  assert.equal((await request("POST", `/api/profiles/${ids[0]}/views`)).status, 401);
  assert.equal((await request("GET", "/api/my/recommendations")).status, 401);
  assert.equal((await request("GET", "/api/my/personalization")).status, 401);
});

test("η προβολή μετρά μία φορά κάθε μισή ώρα", async () => {
  const user = await signUp();
  const view = () => user.request("POST", `/api/profiles/${ids[0]}/views`);
  assert.equal((await view()).status, 204);
  await view();
  assert.deepEqual(await viewsOf(user.id), [{ views: 1 }]);
  await db.query("UPDATE profile_views SET last_viewed_at = now() - interval '1 hour' WHERE user_id = $1", [user.id]);
  await view();
  assert.deepEqual(await viewsOf(user.id), [{ views: 2 }]);
  assert.equal((await user.request("POST", "/api/profiles/00000000-0000-4000-8000-000000000000/views")).status, 404);
});

test("οι προτάσεις εξηγούνται, είναι μόνο δικές μου και χωρίς όσα έχω ήδη δει", async () => {
  const user = await signUp();
  const other = await signUp();
  await user.request("PUT", `/api/bookmarks/${ids[0]}`);
  await recommend(user.id, 1, ids[2]!, null);
  await recommend(user.id, 2, ids[1]!, ids[0]!);

  const { body } = await user.request("GET", "/api/my/recommendations");
  assert.deepEqual(
    body.map(({ name, because }: { name: string; because: unknown }) => [name, because]),
    [
      ["Developer", null],
      ["Resort", { id: ids[0], name: "Hotel", saved: true }],
    ],
  );
  assert.deepEqual((await other.request("GET", "/api/my/recommendations")).body, []);

  await user.request("POST", `/api/profiles/${ids[2]}/views`);
  assert.deepEqual((await user.request("GET", "/api/my/recommendations")).body.length, 1);
});

test("η απενεργοποίηση σβήνει ιστορικό και προτάσεις και σταματά την καταγραφή", async () => {
  const user = await signUp();
  const other = await signUp();
  for (const { request: send } of [user, other]) await send("POST", `/api/profiles/${ids[0]}/views`);
  await recommend(user.id, 1, ids[1]!, ids[0]!);
  assert.deepEqual((await user.request("GET", "/api/my/personalization")).body, { enabled: true, viewedProfiles: 1 });

  const off = await user.request("PUT", "/api/my/personalization", { enabled: false });
  assert.deepEqual(off.body, { enabled: false, viewedProfiles: 0 });
  await user.request("POST", `/api/profiles/${ids[0]}/views`);
  assert.deepEqual(await viewsOf(user.id), []);
  assert.deepEqual((await user.request("GET", "/api/my/recommendations")).body, []);
  assert.equal((await viewsOf(other.id)).length, 1);

  await user.request("PUT", "/api/my/personalization", { enabled: true });
  await user.request("POST", `/api/profiles/${ids[0]}/views`);
  assert.equal((await viewsOf(user.id)).length, 1);
});
