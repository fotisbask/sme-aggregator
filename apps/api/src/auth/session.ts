import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Database } from "../database.ts";
import { forbidden, unauthorized } from "../errors.ts";
import { createToken, hashToken, type Vault } from "../security/vault.ts";
import { deleteSession, findUserBySession, insertSession } from "./repository.ts";
import type { User } from "./schemas.ts";

const COOKIE = "__Host-session";
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const COOKIE_OPTIONS = { path: "/", httpOnly: true, secure: true, sameSite: "strict" } as const;

declare module "fastify" {
  interface FastifyRequest {
    user: User | null;
  }
}

export function registerSessions(app: FastifyInstance, db: Database, vault: Vault) {
  app.decorateRequest("user", null);
  app.addHook("onRequest", async (request) => {
    const token = request.cookies[COOKIE];
    if (!token || !request.url.startsWith("/api/")) return;
    const stored = await findUserBySession(db, hashToken(token));
    if (!stored) return;
    request.user = { id: stored.id, email: vault.decrypt(stored.emailEncrypted, stored.id), role: stored.role };
  });
}

export async function startSession(db: Database, request: FastifyRequest, reply: FastifyReply, userId: string) {
  await endSession(db, request, reply);
  const token = createToken();
  await insertSession(db, hashToken(token), userId, SESSION_SECONDS);
  reply.setCookie(COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_SECONDS });
}

export async function endSession(db: Database, request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[COOKIE];
  if (token) await deleteSession(db, hashToken(token));
  reply.clearCookie(COOKIE, COOKIE_OPTIONS);
}

export async function requireUser(request: FastifyRequest) {
  if (!request.user) throw unauthorized();
}

export async function requireAdmin(request: FastifyRequest) {
  if (!request.user) throw unauthorized();
  if (request.user.role !== "admin") throw forbidden();
}
