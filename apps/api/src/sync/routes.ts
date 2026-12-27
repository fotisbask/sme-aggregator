import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import type { Dependencies } from "../app.ts";
import { ErrorResponse } from "../profiles/schemas.ts";
import { addSyncJob } from "./queue.ts";
import { listSources, sourceIsEnabled } from "./repository.ts";
import { AcceptedJob, JobParams, JobStatus, Source, SyncParams, SyncQuery } from "./schemas.ts";

export const syncRoutes: FastifyPluginAsyncTypebox<Dependencies> = async (app, { db, etlQueue }) => {
  app.get(
    "/sources",
    {
      schema: {
        tags: ["sync"],
        summary: "Οι πηγές και ο τελευταίος συγχρονισμός τους",
        response: { 200: Type.Array(Source) },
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
        response: { 202: AcceptedJob, 400: ErrorResponse, 404: ErrorResponse },
      },
    },
    async (request, reply) => {
      const { source } = request.params;
      const { mode = "incremental" } = request.query;
      if (!(await sourceIsEnabled(db, source))) {
        return reply.code(404).send({ statusCode: 404, error: "Not Found", message: "Άγνωστη ή ανενεργή πηγή" });
      }
      const job = await addSyncJob(etlQueue, source, mode);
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
        response: { 200: JobStatus, 404: ErrorResponse },
      },
    },
    async (request, reply) => {
      const job = await etlQueue.getJob(request.params.id);
      if (!job) {
        return reply.code(404).send({ statusCode: 404, error: "Not Found", message: "Η εργασία δεν βρέθηκε" });
      }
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
