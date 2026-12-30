import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import type { Dependencies } from "../app.ts";
import type { User } from "../auth/schemas.ts";
import { requireUser } from "../auth/session.ts";
import type { Database } from "../database.ts";
import { conflict, forbidden, notFound } from "../errors.ts";
import {
  countFacets,
  createProfile,
  deleteProfile,
  findProfileById,
  findProfiles,
  findProfilesByOwner,
  PORTAL_SOURCE,
  type StoredProfile,
  updateProfile,
} from "./repository.ts";
import { searchProfiles } from "../search/repository.ts";
import {
  ErrorResponse,
  Facets,
  ProfileDetails,
  ProfileInput,
  ProfilePage,
  ProfileParams,
  ProfileQuery,
  ProfileSummary,
} from "./schemas.ts";

async function requireProfile(db: Database, id: string) {
  const profile = await findProfileById(db, id);
  if (!profile) throw notFound("Το προφίλ δεν βρέθηκε");
  return profile;
}

function canEdit(profile: StoredProfile, user: User | null) {
  if (!user || profile.source.key !== PORTAL_SOURCE) return false;
  return user.role === "admin" || profile.ownerId === user.id;
}

async function requireEditableProfile(db: Database, id: string, user: User | null) {
  const profile = await requireProfile(db, id);
  if (profile.source.key !== PORTAL_SOURCE) {
    throw conflict("Το προφίλ ανήκει σε εξωτερική πηγή και αλλάζει μόνο εκεί");
  }
  if (!canEdit(profile, user)) throw forbidden("Μπορείς να αλλάξεις μόνο τα δικά σου προφίλ");
}

export const profileRoutes: FastifyPluginAsyncTypebox<Dependencies> = async (app, { db, encoder }) => {
  const loadDetails = async (id: string, user: User | null) => {
    const profile = await requireProfile(db, id);
    return { ...profile, editable: canEdit(profile, user) };
  };

  app.get(
    "/my/profiles",
    {
      onRequest: [requireUser],
      schema: {
        tags: ["profiles"],
        summary: "Τα προφίλ που δημιούργησα",
        response: { 200: Type.Array(ProfileSummary), 401: ErrorResponse },
      },
    },
    (request) => findProfilesByOwner(db, request.user!.id),
  );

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
      const { items, total } = request.query.q?.trim()
        ? await searchProfiles(db, encoder, request.query)
        : await findProfiles(db, request.query);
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
    (request) => loadDetails(request.params.id, request.user),
  );

  app.post(
    "/profiles",
    {
      onRequest: [requireUser],
      config: { rateLimit: { max: 20, timeWindow: "1 hour" } },
      schema: {
        tags: ["profiles"],
        summary: "Νέο προφίλ απευθείας στο portal",
        body: ProfileInput,
        response: { 201: ProfileDetails, 400: ErrorResponse, 401: ErrorResponse },
      },
    },
    async (request, reply) => {
      const id = await createProfile(db, request.user!.id, request.body);
      return reply.code(201).send(await loadDetails(id, request.user));
    },
  );

  app.put(
    "/profiles/:id",
    {
      onRequest: [requireUser],
      schema: {
        tags: ["profiles"],
        summary: "Αλλαγή προφίλ που δημιουργήθηκε στο portal",
        params: ProfileParams,
        body: ProfileInput,
        response: { 200: ProfileDetails, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (request) => {
      await requireEditableProfile(db, request.params.id, request.user);
      await updateProfile(db, request.params.id, request.body);
      return loadDetails(request.params.id, request.user);
    },
  );

  app.delete(
    "/profiles/:id",
    {
      onRequest: [requireUser],
      schema: {
        tags: ["profiles"],
        summary: "Διαγραφή προφίλ που δημιουργήθηκε στο portal",
        params: ProfileParams,
        response: { 204: Type.Null(), 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (request, reply) => {
      await requireEditableProfile(db, request.params.id, request.user);
      await deleteProfile(db, request.params.id);
      return reply.code(204).send(null);
    },
  );
};
