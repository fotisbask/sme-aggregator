import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { randomUUID } from "node:crypto";
import { Type } from "typebox";
import type { Dependencies } from "../app.ts";
import { conflict, tooManyRequests, unauthorized } from "../errors.ts";
import { ErrorResponse } from "../profiles/schemas.ts";
import { changePassword, deleteUser, findUserByEmail, insertUser } from "./repository.ts";
import { Credentials, CurrentUser, PasswordChange, PasswordConfirmation, Registration } from "./schemas.ts";
import { endSession, requireUser, startSession } from "./session.ts";

const ATTEMPTS = { max: 10, timeWindow: "15 minutes" };

export const authRoutes: FastifyPluginAsyncTypebox<Dependencies> = async (app, { db, vault }) => {
  const unknownUserHash = await vault.hashPassword(randomUUID());
  const accountLimit = app.createRateLimit({
    ...ATTEMPTS,
    keyGenerator: (request) => {
      const { email } = (request.body ?? {}) as { email?: string };
      return `account:${vault.emailIndex(email ?? request.user?.email ?? "").toString("base64url")}`;
    },
  });

  const checkPassword = async (email: string, password: string) => {
    const user = await findUserByEmail(db, vault.emailIndex(email));
    const valid = await vault.verifyPassword(user?.passwordHash ?? unknownUserHash, password);
    return valid ? user : undefined;
  };

  const limitAccount = async (request: Parameters<typeof accountLimit>[0]) => {
    const result = await accountLimit(request);
    if (!result.isAllowed && result.isExceeded) {
      request.log.warn({ event: "account_rate_limited" }, "too many password attempts");
      throw tooManyRequests();
    }
  };

  const options = { config: { rateLimit: ATTEMPTS } };
  const errors = { 400: ErrorResponse, 401: ErrorResponse, 429: ErrorResponse };

  app.get(
    "/auth/me",
    { schema: { tags: ["auth"], summary: "Ο συνδεδεμένος χρήστης", response: { 200: CurrentUser } } },
    async (request) => ({ user: request.user }),
  );

  app.post(
    "/auth/register",
    {
      ...options,
      schema: {
        tags: ["auth"],
        summary: "Νέος λογαριασμός",
        body: Registration,
        response: { 201: CurrentUser, ...errors, 409: ErrorResponse },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      const id = randomUUID();
      const created = await insertUser(
        db,
        id,
        vault.emailIndex(email),
        vault.encrypt(email, id),
        await vault.hashPassword(password),
      );
      if (!created) throw conflict("Υπάρχει ήδη λογαριασμός με αυτό το email");
      await startSession(db, request, reply, id);
      request.log.info({ event: "account_created", userId: id }, "account created");
      return reply.code(201).send({ user: { id, email, role: "user" as const } });
    },
  );

  app.post(
    "/auth/login",
    {
      ...options,
      schema: {
        tags: ["auth"],
        summary: "Σύνδεση",
        body: Credentials,
        response: { 200: CurrentUser, ...errors },
      },
    },
    async (request, reply) => {
      await limitAccount(request);
      const { email, password } = request.body;
      const user = await checkPassword(email, password);
      if (!user) {
        request.log.warn({ event: "login_failed" }, "login failed");
        throw unauthorized("Λάθος email ή κωδικός");
      }
      await startSession(db, request, reply, user.id);
      return { user: { id: user.id, email: vault.decrypt(user.emailEncrypted, user.id), role: user.role } };
    },
  );

  app.post(
    "/auth/logout",
    { schema: { tags: ["auth"], summary: "Αποσύνδεση", response: { 204: Type.Null() } } },
    async (request, reply) => {
      await endSession(db, request, reply);
      return reply.code(204).send(null);
    },
  );

  app.put(
    "/auth/password",
    {
      ...options,
      onRequest: [requireUser],
      schema: {
        tags: ["auth"],
        summary: "Αλλαγή κωδικού και αποσύνδεση από όλες τις συσκευές",
        body: PasswordChange,
        response: { 204: Type.Null(), ...errors },
      },
    },
    async (request, reply) => {
      await limitAccount(request);
      const { currentPassword, newPassword } = request.body;
      const user = await checkPassword(request.user!.email, currentPassword);
      if (!user) throw unauthorized("Ο τωρινός κωδικός είναι λάθος");
      await changePassword(db, user.id, await vault.hashPassword(newPassword));
      await startSession(db, request, reply, user.id);
      request.log.info({ event: "password_changed", userId: user.id }, "password changed");
      return reply.code(204).send(null);
    },
  );

  app.delete(
    "/auth/account",
    {
      ...options,
      onRequest: [requireUser],
      schema: {
        tags: ["auth"],
        summary: "Οριστική διαγραφή λογαριασμού, προφίλ και αποθηκευμένων",
        body: PasswordConfirmation,
        response: { 204: Type.Null(), ...errors },
      },
    },
    async (request, reply) => {
      await limitAccount(request);
      const user = await checkPassword(request.user!.email, request.body.password);
      if (!user) throw unauthorized("Λάθος κωδικός");
      await deleteUser(db, user.id);
      await endSession(db, request, reply);
      request.log.info({ event: "account_deleted", userId: user.id }, "account deleted");
      return reply.code(204).send(null);
    },
  );
};
