import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import type { Dependencies } from "../app.ts";
import { requireAdmin } from "../auth/session.ts";
import { notFound } from "../errors.ts";
import { ErrorResponse } from "../profiles/schemas.ts";
import { addSyncJob } from "./queue.ts";
import { listSources, sourceIsEnabled } from "./repository.ts";
import { AcceptedJob, JobParams, JobStatus, Source, SyncParams, SyncQuery } from "./schemas.ts";

export const syncRoutes: FastifyPluginAsyncTypebox<Dependencies> = async (app, { db, etlQueue }) => {
  app.addHook("onRequest", requireAdmin);

  app.get(
    "/sources",
    {
      schema: {
        tags: ["sync"],
        summary: "Οι πηγές και ο τελευταίος συγχρονισμός τους",
        response: { 200: Type.Array(Source), 401: ErrorResponse, 403: ErrorResponse },
      },
    },
    () => listSources(db),
  );

  app.post(
    "/sync/:source",
    {
      schema: {
        tags: ["sync"],
        summary: "Βάζει έναν συγχρονισμό στην ουρά",
        params: SyncParams,
        querystring: SyncQuery,
        response: { 202: AcceptedJob, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
      },
    },
    async (request, reply) => {
      const { source } = request.params;
      const { mode = "incremental" } = request.query;
      if (!(await sourceIsEnabled(db, source))) throw notFound("Άγνωστη ή ανενεργή πηγή");
      const job = await addSyncJob(etlQueue, source, mode);
      request.log.info({ event: "sync_requested", userId: request.user!.id, source, mode }, "sync requested");
      return reply.code(202).send({ jobId: job.id!, source, mode });
    },
  );

  app.get(
    "/sync/jobs/:id",
    {
      schema: {
        tags: ["sync"],
        summary: "Η πορεία ενός συγχρονισμού",
        params: JobParams,
        response: { 200: JobStatus, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
      },
    },
    async (request) => {
      const job = await etlQueue.getJob(request.params.id);
      if (!job) throw notFound("Η εργασία δεν βρέθηκε");
      const state = await job.getState();
      return {
        jobId: job.id!,
        ...job.data,
        state,
        result: job.returnvalue ?? null,
        error: state === "completed" ? null : job.failedReason || null,
      };
    },
  );
};
