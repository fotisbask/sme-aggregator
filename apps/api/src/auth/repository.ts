import type { Database } from "../database.ts";
import type { User } from "./schemas.ts";

type StoredUser = { id: string; emailEncrypted: Buffer; passwordHash: string; role: User["role"] };

const USER_COLUMNS = `u.id, u.email_encrypted AS "emailEncrypted", u.password_hash AS "passwordHash", u.role`;

export async function insertUser(db: Database, id: string, emailIndex: Buffer, emailEncrypted: Buffer, passwordHash: string) {
  const { rowCount } = await db.query(
    `INSERT INTO users (id, email_index, email_encrypted, password_hash) VALUES ($1, $2, $3, $4)
     ON CONFLICT (email_index) DO NOTHING`,
    [id, emailIndex, emailEncrypted, passwordHash],
  );
  return rowCount === 1;
}

export async function findUserByEmail(db: Database, emailIndex: Buffer) {
  const { rows } = await db.query<StoredUser>(`SELECT ${USER_COLUMNS} FROM users u WHERE u.email_index = $1`, [emailIndex]);
  return rows[0];
}

export async function findUserBySession(db: Database, tokenHash: Buffer) {
  const { rows } = await db.query<StoredUser>(
    `SELECT ${USER_COLUMNS} FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  return rows[0];
}

export async function insertSession(db: Database, tokenHash: Buffer, userId: string, seconds: number) {
  await db.query("DELETE FROM sessions WHERE expires_at <= now()");
  await db.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))",
    [tokenHash, userId, seconds],
  );
}

export async function deleteSession(db: Database, tokenHash: Buffer) {
  await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
}

export async function changePassword(db: Database, userId: string, passwordHash: string) {
  await db.query(
    `WITH updated AS (UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id)
     DELETE FROM sessions WHERE user_id IN (SELECT id FROM updated)`,
    [userId, passwordHash],
  );
}

export async function deleteUser(db: Database, userId: string) {
  await db.query("DELETE FROM users WHERE id = $1", [userId]);
}

export async function makeAdmin(db: Database, emailIndex: Buffer) {
  const { rowCount } = await db.query("UPDATE users SET role = 'admin' WHERE email_index = $1", [emailIndex]);
  return rowCount === 1;
}
