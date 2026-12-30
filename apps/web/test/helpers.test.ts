import assert from "node:assert/strict";
import { test } from "node:test";
import { fastestAt, linesOf, logScale } from "../src/benchmark.ts";
import { apiQuery, toggleFilter, withPage } from "../src/filters.ts";
import { safeEmail, safeReturnPath, safeUrl } from "../src/links.ts";

test("μόνο http και https γίνονται σύνδεσμοι", () => {
  assert.equal(safeUrl("https://example.com/a"), "https://example.com/a");
  for (const value of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", " \tjavascript:x", "x", null, 5]) {
    assert.equal(safeUrl(value), null, String(value));
  }
});

test("το email δεν μπορεί να προσθέσει παραμέτρους στο mailto", () => {
  assert.equal(safeEmail("info@example.com"), "info@example.com");
  assert.equal(safeEmail("a@b.com?bcc=evil@x.com"), null);
});

test("μετά τη σύνδεση δεν γίνεται ανακατεύθυνση σε άλλο site", () => {
  assert.equal(safeReturnPath("/profiles/1?x=2"), "/profiles/1?x=2");
  for (const value of ["https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "evil", "", null]) {
    assert.equal(safeReturnPath(value), "/", String(value));
  }
});

test("τα φίλτρα του URL γίνονται ερώτημα προς το API", () => {
  const params = new URLSearchParams("q= web &type=sme&type=freelancer&page=3&other=1");
  assert.equal(apiQuery(params), "q=web&type=sme&type=freelancer&page=3&pageSize=20");
  assert.equal(new URLSearchParams(apiQuery(new URLSearchParams("page=-4"))).get("page"), "1");
});

test("αλλαγή φίλτρου γυρνά στην πρώτη σελίδα", () => {
  const params = new URLSearchParams("type=sme&page=3");
  assert.equal(toggleFilter(params, "type", "freelancer").toString(), "type=sme&type=freelancer");
  assert.equal(toggleFilter(params, "type", "sme").toString(), "");
  assert.equal(withPage(params, 1).toString(), "type=sme");
});

test("η σύγκριση κρατά την πιο γρήγορη ρύθμιση που πιάνει τον στόχο", () => {
  const row = (ms: number, recall: number) => ({
    method: "lsh",
    settings: {},
    ms,
    recall,
    p95_ms: ms,
    speedup: 1,
    candidates: 1,
  });
  const rows = [row(5, 0.99), row(2, 0.96), row(1, 0.9)];
  assert.equal(fastestAt(rows, "lsh")?.ms, 2);
  assert.equal(fastestAt(rows, "regions"), undefined);
});

test("ο λογαριθμικός άξονας μοιράζει ίσα τις δεκάδες", () => {
  const { ticks, at } = logScale([0.1, 33], 0, 300);
  assert.deepEqual(ticks, [0.1, 1, 10, 100]);
  assert.deepEqual([0.1, 1, 10, 100].map((value) => Math.round(at(value))), [0, 100, 200, 300]);
});

test("το IVF-PQ σχεδιάζεται με μία γραμμή ανά βαθμό συμπίεσης", () => {
  const row = (parts: number, ms: number) => ({
    method: "ivf_pq",
    settings: { parts },
    ms,
    recall: 1,
    p95_ms: ms,
    speedup: 1,
    candidates: 1,
  });
  const lines = linesOf([row(16, 3), row(32, 2), row(16, 1)], "ivf_pq");
  assert.deepEqual(lines.map((line) => line.map(({ ms }) => ms)), [[1, 3], [2]]);
});
