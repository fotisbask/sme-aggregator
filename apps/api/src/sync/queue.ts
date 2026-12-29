import { Queue } from "bullmq";
import type { SyncMode } from "./schemas.ts";

type SyncJob = { source: string; mode: SyncMode };
type SyncStats = Record<string, number>;

export type EtlQueue = Queue<SyncJob, SyncStats | null, "sync">;

export function createEtlQueue(redisUrl: string, password?: string, name = "etl"): EtlQueue {
  return new Queue(name, {
    connection: { url: redisUrl, password },
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: { count: 100 },
      removeOnFail: { count: 100 },
    },
  });
}

export function addSyncJob(queue: EtlQueue, source: string, mode: SyncMode) {
  return queue.add("sync", { source, mode }, { deduplication: { id: `${source}-${mode}` } });
}
