import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api, type Benchmark } from "../api.ts";
import { fastestAt, linesOf, logScale, type Measurement, METHODS, TARGET_RECALL } from "../benchmark.ts";
import { ErrorMessage, Loading } from "../components/Status.tsx";
import { formatNumber } from "../labels.ts";

const decimal = new Intl.NumberFormat("el-GR", { maximumSignificantDigits: 2 });
const percent = new Intl.NumberFormat("el-GR", { style: "percent", maximumFractionDigits: 1 });
const time = (ms: number) => `${decimal.format(ms)} ms`;
const megabytes = (value: number) => `${formatNumber(Math.round(value))} MB`;
const methodName = (id: string) => METHODS.find((method) => method.id === id)?.name ?? id;

export function SearchBenchmarkPage() {
  const { data, error } = useQuery({ queryKey: ["benchmark"], queryFn: api.benchmark, retry: false });
  if (error) return <ErrorMessage error={error} />;
  if (!data) return <Loading />;
  const { size, queries, k } = data.params;

  return (
    <div className="container page">
      <title>Ταχύτητα αναζήτησης | Ταίρι</title>
      <h1>Αναζήτηση σε {formatNumber(size)} προφίλ</h1>
      <p className="lead">
        Για να βρεις τα πιο παρόμοια προφίλ με βεβαιότητα, πρέπει να τα συγκρίνεις όλα. Οι προσεγγιστικές μέθοδοι
        συγκρίνουν λίγα, με αντάλλαγμα να χάνουν μερικά σωστά.
      </p>
      <Comparison data={data} />
      {data.exact.memory_mb && <MemoryComparison data={data} full={data.exact.memory_mb} />}
      <section className="benchmark-section">
        <h2>Χρόνος και ακρίβεια όσο αλλάζουν οι ρυθμίσεις</h2>
        <p className="section-intro">
          Κάθε σημείο είναι μια ρύθμιση. Όσο πιο πάνω και αριστερά, τόσο καλύτερα: περισσότερα σωστά σε λιγότερο χρόνο.
        </p>
        <RecallChart data={data} />
      </section>
      <section className="benchmark-section">
        <h2>Οι μέθοδοι</h2>
        <dl className="method-list">
          {METHODS.map((method) => (
            <div key={method.id}>
              <dt>{method.name}</dt>
              <dd>{method.about}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="benchmark-section">
        <h2>Όλες οι μετρήσεις</h2>
        <p className="section-intro">
          Διάμεσος χρόνος από {formatNumber(queries)} ερωτήματα, σε έναν πυρήνα. Το Recall@{k} είναι το ποσοστό των {k}{" "}
          πραγματικά πιο κοντινών προφίλ που βρέθηκαν. Τα πραγματικά τα δίνει η ακριβής αναζήτηση. Τα προφίλ του πειράματος
          είναι συνθετικά και δεν εμφανίζονται στο site.
        </p>
        <MeasurementTable data={data} />
      </section>
      <p className="benchmark-section">
        <Link to="/analytics">Πίσω στα στατιστικά</Link>
      </p>
    </div>
  );
}

function Comparison({ data }: { data: Benchmark }) {
  const rows = METHODS.flatMap(({ id, name }) => {
    const row = fastestAt(data.methods, id);
    return row ? [{ id, name, ...row }] : [];
  });
  return (
    <section className="benchmark-section">
      <h2>Χρόνος ανά αναζήτηση</h2>
      <p className="section-intro">
        Η πιο γρήγορη ρύθμιση κάθε μεθόδου που βρίσκει τουλάχιστον το {percent.format(TARGET_RECALL)} των σωστών.
      </p>
      <ul className="time-bars">
        <li>
          <span>Σύγκριση με όλα</span>
          <span className="time-bar">
            <span className="bar" style={{ width: "100%" }} />
          </span>
          <span>{time(data.exact.ms)}</span>
        </li>
        {rows.map((row) => (
          <li key={row.id}>
            <span>{row.name}</span>
            <span className="time-bar">
              <span className={`bar ${row.id}`} style={{ width: `${(row.ms / data.exact.ms) * 100}%` }} />
            </span>
            <span>
              {time(row.ms)}, {formatNumber(Math.round(row.speedup))} φορές πιο γρήγορα
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MemoryComparison({ data, full }: { data: Benchmark; full: number }) {
  const rows = METHODS.flatMap(({ id, name }) => {
    const row = fastestAt(data.methods, id);
    return row?.memory_mb ? [{ id, name, memory: row.memory_mb }] : [];
  });
  const max = Math.max(full, ...rows.map((row) => row.memory));
  return (
    <section className="benchmark-section">
      <h2>Μνήμη που χρειάζεται</h2>
      <p className="section-intro">Για τις ίδιες ρυθμίσεις. Το IVF-PQ κρατά τα πλήρη διανύσματα στον δίσκο.</p>
      <ul className="time-bars">
        {[{ id: "exact", name: "Σύγκριση με όλα", memory: full }, ...rows].map((row) => (
          <li key={row.id}>
            <span>{row.name}</span>
            <span className="time-bar">
              <span className={`bar ${row.id}`} style={{ width: `${(row.memory / max) * 100}%` }} />
            </span>
            <span>{megabytes(row.memory)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const WIDTH = 760;
const HEIGHT = 400;
const LEFT = 56;
const RIGHT = 20;
const TOP = 16;
const BOTTOM = 52;

function RecallChart({ data }: { data: Benchmark }) {
  const [active, setActive] = useState<Measurement | null>(null);
  const x = logScale([...data.methods.map((row) => row.ms), data.exact.ms], LEFT, WIDTH - RIGHT);
  const lowest = Math.min(...data.methods.map((row) => row.recall));
  const step = lowest < 0.7 ? 0.1 : 0.05;
  const floor = Math.floor(lowest / step) * step;
  const levels = Array.from({ length: Math.round((1 - floor) / step) + 1 }, (_, i) => 1 - i * step);
  const y = (recall: number) => TOP + ((1 - recall) / (1 - floor)) * (HEIGHT - TOP - BOTTOM);

  return (
    <figure className="recall-chart">
      <ul className="legend">
        {METHODS.map(({ id, name }) => (
          <li key={id} className={`series ${id}`}>
            {name}
          </li>
        ))}
        <li className="series exact">Σύγκριση με όλα</li>
      </ul>
      <div className="chart-scroll">
        <div className="chart-frame">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label="Recall σε σχέση με τον χρόνο, για κάθε μέθοδο">
            {levels.map((level) => (
              <g key={level}>
                <line className="grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(level)} y2={y(level)} />
                <text x={LEFT - 10} y={y(level) + 5} textAnchor="end">
                  {percent.format(level)}
                </text>
              </g>
            ))}
            {x.ticks.map((tick) => (
              <text key={tick} x={x.at(tick)} y={HEIGHT - BOTTOM + 24} textAnchor="middle">
                {time(tick)}
              </text>
            ))}
            <text x={(LEFT + WIDTH - RIGHT) / 2} y={HEIGHT - 6} textAnchor="middle">
              Χρόνος ανά αναζήτηση, κάθε βήμα είναι 10 φορές πιο αργό
            </text>
            {METHODS.map(({ id }) => {
              const lines = linesOf(data.methods, id);
              return (
                <g key={id} className={`series ${id}`}>
                  {lines.map((rows, index) => (
                    <polyline key={index} points={rows.map((row) => `${x.at(row.ms)},${y(row.recall)}`).join(" ")} />
                  ))}
                  {lines.flat().map((row) => (
                    <g
                      key={JSON.stringify(row.settings)}
                      tabIndex={0}
                      role="img"
                      aria-label={describe(row)}
                      onMouseEnter={() => setActive(row)}
                      onMouseLeave={() => setActive(null)}
                      onFocus={() => setActive(row)}
                      onBlur={() => setActive(null)}
                    >
                      <circle className="target" cx={x.at(row.ms)} cy={y(row.recall)} r={14} />
                      <circle className="dot" cx={x.at(row.ms)} cy={y(row.recall)} r={5} />
                    </g>
                  ))}
                </g>
              );
            })}
            <rect className="exact" x={x.at(data.exact.ms) - 5} y={y(1) - 5} width={10} height={10} />
          </svg>
          {active && (
            <div
              className={x.at(active.ms) > WIDTH / 2 ? "chart-tooltip left" : "chart-tooltip"}
              style={{ left: `${(x.at(active.ms) / WIDTH) * 100}%`, top: `${(y(active.recall) / HEIGHT) * 100}%` }}
            >
              <strong>{methodName(active.method)}</strong>
              <span>{percent.format(active.recall)} σωστά</span>
              <span>{time(active.ms)}</span>
              <span>{settingsLabel(active)}</span>
            </div>
          )}
        </div>
      </div>
    </figure>
  );
}

function settingsLabel({ settings }: Measurement) {
  if (settings.tables !== undefined) return `${settings.tables} πίνακες, ${settings.buckets} κάδοι στον καθένα`;
  const regions = `${settings.probes} ${settings.probes === 1 ? "περιοχή" : "περιοχές"}`;
  if (settings.parts === undefined) return regions;
  const rerank = settings.rerank ? `επανέλεγχος ${settings.rerank}` : "χωρίς επανέλεγχο";
  return `${settings.parts} κομμάτια, ${regions}, ${rerank}`;
}

const describe = (row: Measurement) =>
  `${methodName(row.method)}, ${settingsLabel(row)}: ${percent.format(row.recall)} σωστά σε ${time(row.ms)}`;

function MeasurementTable({ data }: { data: Benchmark }) {
  const share = (candidates: number) => percent.format(candidates / data.params.size);
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Πίνακας μετρήσεων">
      <table>
        <thead>
          <tr>
            <th scope="col">Μέθοδος</th>
            <th scope="col">Ρύθμιση</th>
            <th scope="col">Recall@{data.params.k}</th>
            <th scope="col">Χρόνος</th>
            <th scope="col">Χρόνος p95</th>
            <th scope="col">Συγκρίθηκαν</th>
            <th scope="col">Μνήμη</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Σύγκριση με όλα</th>
            <td>Καμία</td>
            <td>{percent.format(1)}</td>
            <td>{time(data.exact.ms)}</td>
            <td>{time(data.exact.p95_ms)}</td>
            <td>{share(data.exact.candidates)}</td>
            <td>{data.exact.memory_mb ? megabytes(data.exact.memory_mb) : "–"}</td>
          </tr>
          {data.methods.map((row) => (
            <tr key={row.method + JSON.stringify(row.settings)}>
              <th scope="row">{methodName(row.method)}</th>
              <td>{settingsLabel(row)}</td>
              <td>{percent.format(row.recall)}</td>
              <td>{time(row.ms)}</td>
              <td>{time(row.p95_ms)}</td>
              <td>{share(row.candidates)}</td>
              <td>{row.memory_mb ? megabytes(row.memory_mb) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
