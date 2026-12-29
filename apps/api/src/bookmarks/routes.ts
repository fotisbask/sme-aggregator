import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import type { Dependencies } from "../app.ts";
import { requireUser } from "../auth/session.ts";
import { notFound } from "../errors.ts";
import { findProfileById, SUMMARY_COLUMNS } from "../profiles/repository.ts";
import { ErrorResponse, ProfileParams, ProfileSummary } from "../profiles/schemas.ts";

export const bookmarkRoutes: FastifyPluginAsyncTypebox<Dependencies> = async (app, { db }) => {
  app.addHook("onRequest", requireUser);

  app.get(
    "/bookmarks",
    {
      schema: {
        tags: ["bookmarks"],
        summary: "Τα αποθηκευμένα προφίλ μου",
        response: { 200: Type.Array(ProfileSummary), 401: ErrorResponse },
      },
    },
    async (request) => {
      const { rows } = await db.query<ProfileSummary>(
        `SELECT ${SUMMARY_COLUMNS}
         FROM bookmarks b
         JOIN profiles p ON p.id = b.profile_id
         JOIN sources s ON s.id = p.source_id
         WHERE b.user_id = $1
         ORDER BY b.created_at DESC, p.id`,
        [request.user!.id],
      );
      return rows;
    },
  );

  app.put(
    "/bookmarks/:id",
    {
      schema: {
        tags: ["bookmarks"],
        summary: "Αποθήκευση προφίλ",
        params: ProfileParams,
        response: { 204: Type.Null(), 401: ErrorResponse, 404: ErrorResponse },
      },
    },
    async (request, reply) => {
      if (!(await findProfileById(db, request.params.id))) throw notFound("Το προφίλ δεν βρέθηκε");
      await db.query("INSERT INTO bookmarks (user_id, profile_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
        request.user!.id,
        request.params.id,
      ]);
      return reply.code(204).send(null);
    },
  );

  app.delete(
    "/bookmarks/:id",
    {
      schema: {
        tags: ["bookmarks"],
        summary: "Αφαίρεση από τα αποθηκευμένα",
        params: ProfileParams,
        response: { 204: Type.Null(), 401: ErrorResponse },
      },
    },
    async (request, reply) => {
      await db.query("DELETE FROM bookmarks WHERE user_id = $1 AND profile_id = $2", [
        request.user!.id,
        request.params.id,
      ]);
      return reply.code(204).send(null);
    },
  );
};
