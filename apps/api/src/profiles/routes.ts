import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import type { Database } from "../database.ts";
import { conflict, notFound } from "../errors.ts";
import {
  countFacets,
  createProfile,
  deleteProfile,
  findProfileById,
  findProfiles,
  PORTAL_SOURCE,
  updateProfile,
} from "./repository.ts";
import {
  ErrorResponse,
  Facets,
  ProfileDetails,
  ProfileInput,
  ProfilePage,
  ProfileParams,
  ProfileQuery,
} from "./schemas.ts";

async function requireProfile(db: Database, id: string) {
  const profile = await findProfileById(db, id);
  if (!profile) throw notFound("Το προφίλ δεν βρέθηκε");
  return profile;
}

async function requireEditableProfile(db: Database, id: string) {
  const profile = await requireProfile(db, id);
  if (profile.source.key !== PORTAL_SOURCE) {
    throw conflict("Το προφίλ ανήκει σε εξωτερική πηγή και αλλάζει μόνο εκεί");
  }
}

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
    (request) => requireProfile(db, request.params.id),
  );

  app.post(
    "/profiles",
    {
      schema: {
        tags: ["profiles"],
        summary: "Νέο προφίλ απευθείας στο portal",
        body: ProfileInput,
        response: { 201: ProfileDetails, 400: ErrorResponse },
      },
    },
    async (request, reply) => {
      const id = await createProfile(db, request.body);
      return reply.code(201).send(await requireProfile(db, id));
    },
  );

  app.put(
    "/profiles/:id",
    {
      schema: {
        tags: ["profiles"],
        summary: "Αλλαγή προφίλ που δημιουργήθηκε στο portal",
        params: ProfileParams,
        body: ProfileInput,
        response: { 200: ProfileDetails, 400: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (request) => {
      await requireEditableProfile(db, request.params.id);
      await updateProfile(db, request.params.id, request.body);
      return requireProfile(db, request.params.id);
    },
  );

  app.delete(
    "/profiles/:id",
    {
      schema: {
        tags: ["profiles"],
        summary: "Διαγραφή προφίλ που δημιουργήθηκε στο portal",
        params: ProfileParams,
        response: { 204: Type.Null(), 400: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (request, reply) => {
      await requireEditableProfile(db, request.params.id);
      await deleteProfile(db, request.params.id);
      return reply.code(204).send(null);
    },
  );
};
