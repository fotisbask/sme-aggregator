import { useState } from "react";
import type { Cluster, Facets } from "../api.ts";
import type { FilterName } from "../filters.ts";
import { clusterLabel, formatNumber, regionLabel, sectorLabel, typeLabel } from "../labels.ts";

const GROUPS: { name: FilterName; title: string; label?: (value: string) => string }[] = [
  { name: "type", title: "Τύπος", label: typeLabel },
  { name: "sector", title: "Κλάδος", label: sectorLabel },
  { name: "region", title: "Περιοχή", label: regionLabel },
  { name: "skill", title: "Προσφέρει" },
  { name: "cluster", title: "Ομάδα", label: clusterLabel },
  { name: "source", title: "Πηγή" },
];
const VISIBLE = 6;

type FiltersProps = {
  facets: Facets;
  clusters: Cluster[];
  params: URLSearchParams;
  onToggle: (name: FilterName, value: string) => void;
};

export function Filters({ facets, clusters, params, onToggle }: FiltersProps) {
  const options = {
    ...facets,
    cluster: clusters.map(({ id, label, profiles }) => ({ value: String(id), label, count: profiles })),
  };
  return GROUPS.filter((group) => options[group.name].length > 0).map((group) => (
    <FilterGroup
      key={group.name}
      title={group.title}
      options={options[group.name].map((option) => ({ ...option, label: group.label?.(option.label) ?? option.label }))}
      selected={params.getAll(group.name)}
      onToggle={(value) => onToggle(group.name, value)}
    />
  ));
}

type FilterGroupProps = {
  title: string;
  options: Facets["type"];
  selected: string[];
  onToggle: (value: string) => void;
};

function FilterGroup({ title, options, selected, onToggle }: FilterGroupProps) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? options : options.filter((o, i) => i < VISIBLE || selected.includes(o.value));
  return (
    <fieldset className="filter-group">
      <legend>{title}</legend>
      {visible.map(({ value, label, count }) => (
        <label key={value} className="check">
          <input type="checkbox" checked={selected.includes(value)} onChange={() => onToggle(value)} />
          <span>{label}</span>
          <span className="count">{formatNumber(count)}</span>
        </label>
      ))}
      {options.length > VISIBLE && (
        <button type="button" className="link-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Λιγότερα" : `Όλα (${options.length})`}
        </button>
      )}
    </fieldset>
  );
}
