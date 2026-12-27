import { type Static, Type } from "typebox";

const Timestamp = Type.Unsafe<Date>({ type: "string", format: "date-time" });

export const SyncMode = Type.Union([Type.Literal("incremental"), Type.Literal("full")]);

export const SyncParams = Type.Object({ source: Type.String({ examples: ["smehub"] }) });
export const SyncQuery = Type.Object({ mode: Type.Optional(SyncMode) });
export const JobParams = Type.Object({ id: Type.String() });

export const AcceptedJob = Type.Object({ jobId: Type.String(), source: Type.String(), mode: SyncMode });

export const JobStatus = Type.Object({
  jobId: Type.String(),
  source: Type.String(),
  mode: SyncMode,
  state: Type.String({ description: "waiting, active, delayed, completed ή failed" }),
  result: Type.Union([Type.Record(Type.String(), Type.Integer()), Type.Null()]),
  error: Type.Union([Type.String(), Type.Null()]),
});

export const Source = Type.Object({
  key: Type.String(),
  name: Type.String(),
  url: Type.String(),
  enabled: Type.Boolean(),
  profiles: Type.Integer({ description: "Ενεργά προφίλ από αυτή την πηγή" }),
  lastRun: Type.Union([
    Type.Object({
      mode: SyncMode,
      status: Type.String(),
      startedAt: Timestamp,
      finishedAt: Type.Union([Timestamp, Type.Null()]),
      inserted: Type.Integer(),
      updated: Type.Integer(),
      unchanged: Type.Integer(),
      rejected: Type.Integer(),
      deactivated: Type.Integer(),
      error: Type.Union([Type.String(), Type.Null()]),
    }),
    Type.Null(),
  ]),
});

export type SyncMode = Static<typeof SyncMode>;
export type Source = Static<typeof Source>;
