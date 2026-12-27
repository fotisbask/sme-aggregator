import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { startTestApp } from "./setup.ts";

const { db, etlQueue, sourceId, request, stop } = await startTestApp();
after(stop);
beforeEach(() => etlQueue.obliterate({ force: true }));

test("το sync μπαίνει στην ουρά και απαντά αμέσως με 202", async () => {
  const { status, body } = await request("POST", "/sync/test-api?mode=full");
  assert.equal(status, 202);
  const job = await etlQueue.getJob(body.jobId);
  assert.deepEqual(job?.data, { source: "test-api", mode: "full" });
});

test("χωρίς mode γίνεται incremental", async () => {
  assert.equal((await request("POST", "/sync/test-api")).body.mode, "incremental");
});

test("δεύτερο ίδιο αίτημα δεν βάζει δεύτερη εργασία", async () => {
  const first = await request("POST", "/sync/test-api");
  const second = await request("POST", "/sync/test-api");
  assert.equal(second.body.jobId, first.body.jobId);
  assert.equal(await etlQueue.getWaitingCount(), 1);
});

test("άγνωστη πηγή, εργασία ή mode απορρίπτεται", async () => {
  assert.equal((await request("POST", "/sync/unknown")).status, 404);
  assert.equal((await request("POST", "/sync/test-api?mode=fast")).status, 400);
  assert.equal((await request("GET", "/sync/jobs/999")).status, 404);
});

test("η πορεία της εργασίας φαίνεται από το API", async () => {
  const { body } = await request("POST", "/sync/test-api");
  const job = await request("GET", `/sync/jobs/${body.jobId}`);
  assert.deepEqual(job.body, {
    jobId: body.jobId,
    source: "test-api",
    mode: "incremental",
    state: "waiting",
    result: null,
    error: null,
  });
});

test("κάθε πηγή δείχνει τον τελευταίο συγχρονισμό της", async () => {
  await db.query(
    `INSERT INTO sync_runs (source_id, mode, status, started_at, inserted)
     VALUES ($1, 'full', 'succeeded', '2026-01-01', 7), ($1, 'incremental', 'failed', '2026-01-02', 0)`,
    [sourceId],
  );
  const { body } = await request("GET", "/sources");
  const source = body.find((s: { key: string }) => s.key === "test-api");
  assert.equal(source.profiles, 0);
  assert.equal(source.lastRun.status, "failed");
});
