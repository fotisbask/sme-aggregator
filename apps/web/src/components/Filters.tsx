import { useState } from "react";
import type { Facets } from "../api.ts";
import type { FilterName } from "../filters.ts";
import { formatNumber, regionLabel, sectorLabel, typeLabel } from "../labels.ts";

const GROUPS: { name: FilterName; title: string; label?: (value: string) => string }[] = [
  { name: "type", title: "Τύπος", label: typeLabel },
  { name: "sector", title: "Κλάδος", label: sectorLabel },
  { name: "region", title: "Περιοχή", label: regionLabel },
  { name: "skill", title: "Προσφέρει" },
  { name: "source", title: "Πηγή" },
];
const VISIBLE = 6;

type FiltersProps = { facets: Facets; params: URLSearchParams; onToggle: (name: FilterName, value: string) => void };

export function Filters({ facets, params, onToggle }: FiltersProps) {
  return GROUPS.map((group) => (
    <FilterGroup
      key={group.name}
      title={group.title}
      options={facets[group.name].map((option) => ({ ...option, label: group.label?.(option.value) ?? option.label }))}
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
