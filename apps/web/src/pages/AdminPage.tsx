import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api, type Source, type SyncMode } from "../api.ts";
import { ErrorMessage, Loading } from "../components/Status.tsx";
import { formatNumber, formatTime } from "../labels.ts";

const RUN_LABELS: Record<string, string> = { running: "Σε εξέλιξη", succeeded: "Επιτυχία", failed: "Αποτυχία" };
const JOB_LABELS: Record<string, string> = {
  waiting: "Στην ουρά. Αν μείνει εδώ, έλεγξε ότι τρέχει ο worker.",
  active: "Συγχρονίζεται τώρα",
  delayed: "Απέτυχε, θα ξαναδοκιμάσει",
  completed: "Ολοκληρώθηκε",
  failed: "Απέτυχε",
};
const DONE = ["completed", "failed"];

export function AdminPage() {
  const { data: sources, error } = useQuery({ queryKey: ["sources"], queryFn: api.sources });
  if (error) return <ErrorMessage error={error} />;
  if (!sources) return <Loading />;
  return (
    <div className="container page">
      <title>Πηγές | Ταίρι</title>
      <h1>Πηγές</h1>
      <p className="lead">Ο μερικός συγχρονισμός φέρνει ό,τι άλλαξε. Ο πλήρης βρίσκει και όσα διαγράφηκαν.</p>
      {sources
        .filter((source) => source.enabled)
        .map((source) => (
          <SourceRow key={source.key} source={source} />
        ))}
    </div>
  );
}

function SourceRow({ source }: { source: Source }) {
  const queryClient = useQueryClient();
  const start = useMutation({ mutationFn: (mode: SyncMode) => api.startSync(source.key, mode) });
  const jobId = start.data?.jobId;
  const { data: job } = useQuery({
    queryKey: ["job", jobId],
    queryFn: () => api.job(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: ({ state }) => (DONE.includes(state.data?.state ?? "") ? false : 1500),
  });
  const state = job?.state;
  const busy = Boolean(jobId) && !DONE.includes(state ?? "");
  useEffect(() => {
    if (!state || !DONE.includes(state)) return;
    for (const key of ["sources", "facets", "profiles"]) queryClient.invalidateQueries({ queryKey: [key] });
  }, [state, queryClient]);

  const run = source.lastRun;
  return (
    <section className="source-row">
      <div>
        <h2>{source.name}</h2>
        <p className="muted">{formatNumber(source.profiles)} ενεργά προφίλ</p>
      </div>
      {run ? (
        <dl className="run">
          <div>
            <dt>Τελευταίος</dt>
            <dd>{formatTime(run.startedAt)}</dd>
          </div>
          <div>
            <dt>Κατάσταση</dt>
            <dd className={run.status}>{RUN_LABELS[run.status] ?? run.status}</dd>
          </div>
          <div>
            <dt>Νέα</dt>
            <dd>{formatNumber(run.inserted)}</dd>
          </div>
          <div>
            <dt>Άλλαξαν</dt>
            <dd>{formatNumber(run.updated)}</dd>
          </div>
          <div>
            <dt>Απορρίφθηκαν</dt>
            <dd>{formatNumber(run.rejected)}</dd>
          </div>
        </dl>
      ) : (
        <p className="muted">Δεν έχει συγχρονιστεί ακόμα</p>
      )}
      <div className="actions">
        <button type="button" className="button secondary" disabled={busy} onClick={() => start.mutate("incremental")}>
          Μερικός
        </button>
        <button type="button" className="button secondary" disabled={busy} onClick={() => start.mutate("full")}>
          Πλήρης
        </button>
      </div>
      {(state || start.error) && (
        <p className="source-status" role="status">
          {start.error?.message ?? JOB_LABELS[state!] ?? state}
        </p>
      )}
    </section>
  );
}
