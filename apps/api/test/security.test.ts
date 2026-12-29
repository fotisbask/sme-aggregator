import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { createVault, hashToken } from "../src/security/vault.ts";
import { PASSWORD, startTestApp } from "./setup.ts";

const { app, db, signUp, request, stop } = await startTestApp();
after(stop);

const login = (email: string, password: string, remoteAddress: string) =>
  app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password }, remoteAddress });

test("στη βάση δεν υπάρχει ούτε email ούτε κωδικός ούτε token σε αναγνώσιμη μορφή", async () => {
  const user = await signUp();
  const stored = (await db.query("SELECT * FROM users WHERE id = $1", [user.id])).rows[0];
  const dump = Buffer.concat([stored.email_encrypted, stored.email_index, Buffer.from(stored.password_hash)]);
  assert.equal(dump.includes(user.email), false);
  assert.equal(dump.includes(PASSWORD), false);
  assert.match(stored.password_hash, /^\$argon2id\$/);

  const token = user.cookies["__Host-session"];
  const session = (await db.query("SELECT token_hash FROM sessions WHERE user_id = $1", [user.id])).rows[0];
  assert.deepEqual(session.token_hash, hashToken(token));
  assert.equal(session.token_hash.includes(token), false);
});

test("η κρυπτογράφηση είναι τυχαία, εντοπίζει αλλοιώσεις και δένεται με τον χρήστη", () => {
  const vault = createVault(randomBytes(32).toString("base64url"));
  const box = vault.encrypt("maria@example.com", "user-1");
  assert.equal(vault.decrypt(box, "user-1"), "maria@example.com");
  assert.notDeepEqual(box, vault.encrypt("maria@example.com", "user-1"));
  assert.throws(() => vault.decrypt(box, "user-2"));
  box[box.length - 1] ^= 1;
  assert.throws(() => vault.decrypt(box, "user-1"));
  assert.throws(() => createVault("short"));
  assert.throws(() => createVault(undefined));
});

test("το cookie δεν διαβάζεται από JavaScript και δεν φεύγει σε άλλο site", async () => {
  const { email } = await signUp();
  const response = await login(email, PASSWORD, "10.1.0.1");
  assert.equal(response.statusCode, 200);
  const cookie = [response.headers["set-cookie"]].flat().at(-1)!;
  for (const flag of ["__Host-session=", "HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) {
    assert.ok(cookie.includes(flag), flag);
  }
  assert.equal(response.body.includes(cookie.split(/[=;]/)[1]), false);
});

test("λάθος κωδικός και άγνωστο email δίνουν την ίδια απάντηση", async () => {
  const { email } = await signUp();
  const wrong = await login(email, "wrong password!", "10.1.0.2");
  const unknown = await login("nobody@example.com", "wrong password!", "10.1.0.2");
  assert.equal(wrong.statusCode, 401);
  assert.equal(wrong.body, unknown.body);
});

test("αδύναμοι κωδικοί και λάθος email απορρίπτονται", async () => {
  const register = (payload: object) => request("POST", "/api/auth/register", payload);
  assert.equal((await register({ email: "a@example.com", password: "short" })).status, 400);
  assert.equal((await register({ email: "not-an-email", password: PASSWORD })).status, 400);
});

test("το ίδιο email δεν γράφεται δεύτερη φορά, ούτε με κεφαλαία", async () => {
  const { email } = await signUp();
  const response = await request("POST", "/api/auth/register", { email: email.toUpperCase(), password: PASSWORD });
  assert.equal(response.status, 409);
});

test("ο ρόλος δεν ορίζεται από το αίτημα", async () => {
  const { body } = await request("POST", "/api/auth/register", {
    email: "wannabe@example.com",
    password: PASSWORD,
    role: "admin",
  });
  assert.equal(body.user.role, "user");
});

test("10 αποτυχίες κλειδώνουν προσωρινά τον λογαριασμό, ακόμα κι από διαφορετικές διευθύνσεις", async () => {
  const { email } = await signUp();
  for (let i = 0; i < 10; i++) {
    assert.equal((await login(email, "wrong password!", `10.2.0.${i}`)).statusCode, 401);
  }
  assert.equal((await login(email, PASSWORD, "10.2.0.99")).statusCode, 429);
});

test("μία διεύθυνση δεν δοκιμάζει άπειρους λογαριασμούς", async () => {
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push((await login(`u${i}@example.com`, "wrong password!", "10.3.0.1")).statusCode);
  assert.equal(statuses.at(-1), 429);
});

test("η αποσύνδεση ακυρώνει το token στον server", async () => {
  const user = await signUp();
  assert.equal((await user.request("GET", "/api/auth/me")).body.user.email, user.email);
  await user.request("POST", "/api/auth/logout");
  assert.equal((await user.request("GET", "/api/auth/me")).body.user, null);
});

test("ληγμένο token δεν γίνεται δεκτό", async () => {
  const user = await signUp();
  await db.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1", [user.id]);
  assert.equal((await user.request("GET", "/api/my/profiles")).status, 401);
});

test("η αλλαγή κωδικού αποσυνδέει τις υπόλοιπες συσκευές", async () => {
  const user = await signUp();
  const newPassword = "another long password";
  const wrong = await user.request("PUT", "/api/auth/password", { currentPassword: "nope", newPassword });
  assert.equal(wrong.status, 401);
  const changed = await user.request("PUT", "/api/auth/password", { currentPassword: PASSWORD, newPassword });
  assert.equal(changed.status, 204);
  assert.equal((await user.request("GET", "/api/auth/me")).body.user, null);
  assert.equal((await login(user.email, PASSWORD, "10.4.0.1")).statusCode, 401);
  assert.equal((await login(user.email, newPassword, "10.4.0.1")).statusCode, 200);
});

test("η διαγραφή λογαριασμού σβήνει τα πάντα του", async () => {
  const user = await signUp();
  const { body: profile } = await user.request("POST", "/api/profiles", {
    type: "freelancer",
    name: "Temp",
    profileUrl: "https://example.com",
  });
  await user.request("PUT", `/api/bookmarks/${profile.id}`);
  assert.equal((await user.request("DELETE", "/api/auth/account", { password: "wrong" })).status, 401);
  assert.equal((await user.request("DELETE", "/api/auth/account", { password: PASSWORD })).status, 204);
  assert.equal((await request("GET", `/api/profiles/${profile.id}`)).status, 404);
  const left = await db.query("SELECT 1 FROM users WHERE id = $1 UNION ALL SELECT 1 FROM sessions WHERE user_id = $1", [user.id]);
  assert.equal(left.rowCount, 0);
});

test("αιτήματα από άλλο site μπλοκάρονται", async () => {
  const user = await signUp();
  const send = (headers: Record<string, string>) =>
    app.inject({ method: "POST", url: "/api/auth/logout", cookies: user.cookies, headers });
  assert.equal((await send({ "sec-fetch-site": "cross-site" })).statusCode, 403);
  assert.equal((await send({ "sec-fetch-site": "same-site" })).statusCode, 403);
  assert.equal((await send({ origin: "https://evil.example" })).statusCode, 403);
  assert.equal((await send({ origin: "null" })).statusCode, 403);
  assert.equal((await user.request("GET", "/api/auth/me")).body.user.id, user.id);
  assert.equal((await send({ "sec-fetch-site": "same-origin" })).statusCode, 204);
});

test("φόρμα άλλου site δεν περνά ως JSON", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { "content-type": "text/plain" },
    payload: JSON.stringify({ email: "a@example.com", password: "x" }),
  });
  assert.equal(response.statusCode, 415);
});

test("οι κεφαλίδες ασφαλείας υπάρχουν παντού", async () => {
  for (const url of ["/api/profiles", "/api/nothing", "/docs/"]) {
    const { headers } = await app.inject(url);
    assert.equal(headers["x-content-type-options"], "nosniff", url);
    assert.equal(headers["x-frame-options"], "DENY", url);
    assert.ok(headers["content-security-policy"], url);
  }
  const policy = String((await app.inject("/api/profiles")).headers["content-security-policy"]);
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.doesNotMatch(policy, /unsafe/);
});

test("SQL injection στην αναζήτηση και στα φίλτρα δεν έχει αποτέλεσμα", async () => {
  const attack = encodeURIComponent("'; DROP TABLE profiles; --");
  for (const name of ["q", "sector", "region", "source", "skill"]) {
    const { status, body } = await request("GET", `/api/profiles?${name}=${attack}`);
    assert.equal(status, 200);
    assert.equal(body.total, 0);
  }
  assert.ok((await request("GET", "/api/profiles")).status === 200);
});

test("τα εσωτερικά σφάλματα δεν φαίνονται στον χρήστη", async () => {
  const broken = { query: async () => Promise.reject(new Error("password=secret at 10.0.0.5")) };
  const { buildApp } = await import("../src/app.ts");
  const vault = createVault(randomBytes(32).toString("base64url"));
  const other = await buildApp({ db: broken as never, etlQueue: null as never, vault });
  const response = await other.inject("/api/profiles");
  assert.equal(response.statusCode, 500);
  assert.equal(response.body.includes("secret"), false);
  await other.close();
});

test("τα αποθηκευμένα είναι προσωπικά", async () => {
  const first = await signUp();
  const second = await signUp();
  const { body: profile } = await first.request("POST", "/api/profiles", {
    type: "sme",
    name: "Saved",
    profileUrl: "https://example.com",
  });
  assert.equal((await first.request("PUT", `/api/bookmarks/${profile.id}`)).status, 204);
  assert.equal((await first.request("PUT", `/api/bookmarks/${profile.id}`)).status, 204);
  assert.deepEqual((await first.request("GET", "/api/bookmarks")).body.map((p: { id: string }) => p.id), [profile.id]);
  assert.deepEqual((await second.request("GET", "/api/bookmarks")).body, []);
  assert.equal((await request("GET", "/api/bookmarks")).status, 401);
  await first.request("DELETE", `/api/bookmarks/${profile.id}`);
  assert.deepEqual((await first.request("GET", "/api/bookmarks")).body, []);
});

test("το site σερβίρεται χωρίς πρόσβαση σε αρχεία έξω από τον φάκελό του", async () => {
  const { mkdtemp, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { buildApp } = await import("../src/app.ts");
  const webRoot = await mkdtemp(join(tmpdir(), "web-"));
  await writeFile(join(webRoot, "index.html"), "<title>site</title>");
  const vault = createVault(randomBytes(32).toString("base64url"));
  const site = await buildApp({ db, etlQueue: null as never, vault }, { webRoot });

  for (const url of ["/", "/search", "/profiles/1"]) {
    assert.match((await site.inject(url)).body, /site/, url);
  }
  for (const url of ["/assets/missing.js", "/api/missing"]) {
    assert.equal((await site.inject(url)).statusCode, 404, url);
  }
  for (const url of ["/../../.env", "/..%2f..%2f.env", "/%2e%2e/%2e%2e/etc/passwd", "/.env"]) {
    assert.doesNotMatch((await site.inject(url)).body, /SECRET|root:/, url);
  }
  await site.close();
});
