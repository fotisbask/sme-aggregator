import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import type { Database } from "../database.ts";
import { notFound } from "../errors.ts";
import { findProfileById } from "../profiles/repository.ts";
import { ErrorResponse, ProfileParams } from "../profiles/schemas.ts";
import { Benchmark, findBenchmark } from "./benchmark.ts";
import { findBestMatches, findPartners, findSimilar, listClusters } from "./repository.ts";
import { Cluster, LimitQuery, Match, Partner, SimilarProfile } from "./schemas.ts";

export const recommendationRoutes: FastifyPluginAsyncTypebox<{ db: Database }> = async (app, { db }) => {
  const requireProfile = async (id: string) => {
    if (!(await findProfileById(db, id))) throw notFound("Το προφίλ δεν βρέθηκε");
  };

  app.get(
    "/profiles/:id/similar",
    {
      schema: {
        tags: ["recommendations"],
        summary: "Προφίλ που μοιάζουν με αυτό",
        params: ProfileParams,
        querystring: LimitQuery,
        response: { 200: Type.Array(SimilarProfile), 400: ErrorResponse, 404: ErrorResponse },
      },
    },
    async (request) => {
      await requireProfile(request.params.id);
      return findSimilar(db, request.params.id, request.query.limit);
    },
  );

  app.get(
    "/profiles/:id/partners",
    {
      schema: {
        tags: ["recommendations"],
        summary: "Πιθανοί συνεργάτες με συμπληρωματικές δεξιότητες",
        params: ProfileParams,
        querystring: LimitQuery,
        response: { 200: Type.Array(Partner), 400: ErrorResponse, 404: ErrorResponse },
      },
    },
    async (request) => {
      await requireProfile(request.params.id);
      return findPartners(db, request.params.id, request.query.limit);
    },
  );

  app.get(
    "/matches/best",
    {
      schema: {
        tags: ["recommendations"],
        summary: "Τα καλύτερα αμοιβαία ταιριάσματα, ένα ανά κλάδο",
        querystring: LimitQuery,
        response: { 200: Type.Array(Match), 400: ErrorResponse },
      },
    },
    (request) => findBestMatches(db, request.query.limit),
  );

  app.get(
    "/clusters",
    {
      schema: {
        tags: ["recommendations"],
        summary: "Οι ομάδες προφίλ που βρήκε το Spark",
        response: { 200: Type.Array(Cluster) },
      },
    },
    () => listClusters(db),
  );

  app.get(
    "/search-benchmark",
    {
      schema: {
        tags: ["recommendations"],
        summary: "Σύγκριση ακριβούς και προσεγγιστικής αναζήτησης σε πάνω από 1 εκατομμύριο προφίλ",
        response: { 200: Benchmark, 404: ErrorResponse },
      },
    },
    async () => {
      const benchmark = await findBenchmark(db);
      if (!benchmark) throw notFound("Το πείραμα δεν έχει τρέξει ακόμη. Ξεκινά με npm run benchmark.");
      return benchmark;
    },
  );
};
