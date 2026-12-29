import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import type { Dependencies } from "../app.ts";
import { requireUser } from "../auth/session.ts";
import { notFound } from "../errors.ts";
import { findProfileById } from "../profiles/repository.ts";
import { ErrorResponse, ProfileParams } from "../profiles/schemas.ts";
import { LimitQuery } from "../recommendations/schemas.ts";
import { findPersonalization, findPersonalRecommendations, recordView, setPersonalization } from "./repository.ts";
import { Personalization, PersonalizationChange, PersonalRecommendation } from "./schemas.ts";

export const personalizationRoutes: FastifyPluginAsyncTypebox<Dependencies> = async (app, { db }) => {
  app.addHook("onRequest", requireUser);

  app.post(
    "/profiles/:id/views",
    {
      schema: {
        tags: ["personalization"],
        summary: "Καταγράφει ότι είδα ένα προφίλ, αν έχω ενεργές τις προσωπικές προτάσεις",
        params: ProfileParams,
        response: { 204: Type.Null(), 400: ErrorResponse, 401: ErrorResponse, 404: ErrorResponse },
      },
    },
    async (request, reply) => {
      if (!(await findProfileById(db, request.params.id))) throw notFound("Το προφίλ δεν βρέθηκε");
      await recordView(db, request.user!.id, request.params.id);
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/my/recommendations",
    {
      schema: {
        tags: ["personalization"],
        summary: "Προτάσεις από όσα είδα και αποθήκευσα",
        querystring: LimitQuery,
        response: { 200: Type.Array(PersonalRecommendation), 400: ErrorResponse, 401: ErrorResponse },
      },
    },
    (request) => findPersonalRecommendations(db, request.user!.id, request.query.limit),
  );

  app.get(
    "/my/personalization",
    {
      schema: {
        tags: ["personalization"],
        summary: "Αν είναι ενεργές οι προσωπικές προτάσεις",
        response: { 200: Personalization, 401: ErrorResponse },
      },
    },
    (request) => findPersonalization(db, request.user!.id),
  );

  app.put(
    "/my/personalization",
    {
      schema: {
        tags: ["personalization"],
        summary: "Ενεργοποίηση ή απενεργοποίηση. Η απενεργοποίηση σβήνει το ιστορικό προβολών",
        body: PersonalizationChange,
        response: { 200: Personalization, 400: ErrorResponse, 401: ErrorResponse },
      },
    },
    async (request) => {
      await setPersonalization(db, request.user!.id, request.body.enabled);
      return findPersonalization(db, request.user!.id);
    },
  );
};
