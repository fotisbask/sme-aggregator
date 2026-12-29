import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, type Cluster, type Facets } from "../api.ts";
import { ErrorMessage, Loading } from "../components/Status.tsx";
import type { FilterName } from "../filters.ts";
import { clusterLabel, countProfiles, formatNumber, regionLabel, sectorLabel, typeLabel } from "../labels.ts";

export function AnalyticsPage() {
  const { data: facets, error } = useQuery({ queryKey: ["facets"], queryFn: api.facets });
  const { data: clusters = [] } = useQuery({ queryKey: ["clusters"], queryFn: api.clusters });
  if (error) return <ErrorMessage error={error} />;
  if (!facets) return <Loading />;
  const total = facets.type.reduce((sum, { count }) => sum + count, 0);

  return (
    <div className="container page">
      <title>Στατιστικά | Ταίρι</title>
      <h1>Στατιστικά</h1>
      <p className="lead">{countProfiles(total)} από όλες τις πηγές. Πάτησε μια γραμμή για να δεις ποια είναι.</p>
      <SkillGap facets={facets} />
      <div className="chart-grid">
        <BarChart title="Ανά τύπο" name="type" values={facets.type} label={typeLabel} />
        <BarChart title="Ανά πηγή" name="source" values={facets.source} />
        <BarChart title="Ανά κλάδο" name="sector" values={facets.sector} label={sectorLabel} />
        <BarChart title="Ανά περιοχή" name="region" values={facets.region} label={regionLabel} />
      </div>
      {clusters.length > 0 && <Clusters clusters={clusters} />}
      <section className="clusters">
        <h2>Αναζήτηση σε ένα εκατομμύριο προφίλ</h2>
        <p className="section-intro">
          Πόσο γρηγορότερα βρίσκουμε παρόμοια προφίλ αν δεν τα συγκρίνουμε όλα, και πόσα σωστά αποτελέσματα χάνουμε.
        </p>
        <Link to="/analytics/search-speed">Δες το πείραμα</Link>
      </section>
    </div>
  );
}

function Clusters({ clusters }: { clusters: Cluster[] }) {
  return (
    <section className="clusters">
      <h2>Ομάδες που βρήκε η ανάλυση</h2>
      <p className="section-intro">
        Ο αλγόριθμος χώρισε τα προφίλ με βάση όσα γράφουν. Το όνομα κάθε ομάδας είναι ο πιο συχνός κλάδος της, και από κάτω
        οι λέξεις που την ξεχωρίζουν.
      </p>
      <ul>
        {clusters.map((cluster) => (
          <li key={cluster.id}>
            <h3>
              <Link to={`/search?cluster=${cluster.id}`}>{clusterLabel(cluster.label)}</Link>
            </h3>
            <p>{countProfiles(cluster.profiles)}</p>
            <p className="muted">{cluster.topTerms.join(", ")}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

type BarChartProps = { title: string; name: FilterName; values: Facets["type"]; label?: (value: string) => string };

function BarChart({ title, name, values, label }: BarChartProps) {
  const max = Math.max(...values.map(({ count }) => count), 1);
  return (
    <section>
      <h2>{title}</h2>
      <ul className="bars">
        {values.map((item) => (
          <li key={item.value}>
            <Link to={`/search?${new URLSearchParams({ [name]: item.value })}`}>
              <span>{label?.(item.value) ?? item.label}</span>
              <span className="bar-value">{formatNumber(item.count)}</span>
              <span className="bar" style={{ width: `${(item.count / max) * 100}%` }} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SkillGap({ facets }: { facets: Facets }) {
  const offered = new Map(facets.skill.map(({ value, count }) => [value, count]));
  const skills = facets.need.slice(0, 10).map(({ value, count }) => ({ value, needed: count, offered: offered.get(value) ?? 0 }));
  const max = Math.max(...skills.flatMap((skill) => [skill.needed, skill.offered]), 1);
  return (
    <section className="skill-gap">
      <h2>Οι πιο περιζήτητες δεξιότητες</h2>
      <p className="section-intro">Όπου το κίτρινο είναι μακρύτερο από το μπλε, λείπουν άνθρωποι.</p>
      <ul className="legend">
        <li className="need">Την ψάχνουν</li>
        <li className="offer">Την προσφέρουν</li>
      </ul>
      <ul className="gap-rows">
        {skills.map((skill) => (
          <li key={skill.value}>
            <Link to={`/search?${new URLSearchParams({ skill: skill.value })}`}>{skill.value}</Link>
            <span className="gap-bars">
              <GapBar kind="need" value={skill.needed} max={max} label="την ψάχνουν" />
              <GapBar kind="offer" value={skill.offered} max={max} label="την προσφέρουν" />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GapBar({ kind, value, max, label }: { kind: "need" | "offer"; value: number; max: number; label: string }) {
  return (
    <span className="gap-bar">
      <span className={`bar ${kind}`} style={{ width: `${(value / max) * 100}%` }} />
      <span>
        {formatNumber(value)}
        <span className="visually-hidden"> {label}</span>
      </span>
    </span>
  );
}
