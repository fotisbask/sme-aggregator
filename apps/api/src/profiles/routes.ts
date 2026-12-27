import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import type { Database } from "../database.ts";
import { countFacets, findProfileById, findProfiles } from "./repository.ts";
import { ErrorResponse, Facets, ProfileDetails, ProfilePage, ProfileParams, ProfileQuery } from "./schemas.ts";

export const profileRoutes: FastifyPluginAsyncTypebox<{ db: Database }> = async (app, { db }) => {
  app.get(
    "/profiles",
    {
      schema: {
        tags: ["profiles"],
        summary: "Αναζήτηση προφίλ με φίλτρα και σελιδοποίηση",
        querystring: ProfileQuery,
        response: { 200: ProfilePage, 400: ErrorResponse },
      },
    },
    async (request) => {
      const { items, total } = await findProfiles(db, request.query);
      return { items, page: request.query.page, pageSize: request.query.pageSize, total };
    },
  );

  app.get(
    "/profiles/facets",
    {
      schema: {
        tags: ["profiles"],
        summary: "Διαθέσιμες τιμές φίλτρων και πλήθος προφίλ σε καθεμία",
        response: { 200: Facets },
      },
    },
    () => countFacets(db),
  );

  app.get(
    "/profiles/:id",
    {
      schema: {
        tags: ["profiles"],
        summary: "Όλα τα στοιχεία ενός προφίλ",
        params: ProfileParams,
        response: { 200: ProfileDetails, 400: ErrorResponse, 404: ErrorResponse },
      },
    },
    async (request, reply) => {
      const profile = await findProfileById(db, request.params.id);
      if (!profile) {
        return reply.code(404).send({ statusCode: 404, error: "Not Found", message: "Το προφίλ δεν βρέθηκε" });
      }
      return profile;
    },
  );
};
