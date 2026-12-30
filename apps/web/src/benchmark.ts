import type { Benchmark } from "./api.ts";

export type Measurement = Benchmark["methods"][number];

export const TARGET_RECALL = 0.95;

export const METHODS = [
  { id: "lsh", name: "LSH", about: "Τυχαίες τομές χωρίζουν τα προφίλ σε κάδους και ψάχνουμε μόνο τους κοντινούς." },
  {
    id: "learned_hashing",
    name: "LSH με μάθηση",
    about: "Οι τομές δεν είναι τυχαίες, τις μαθαίνει ένα μοντέλο από τα ίδια τα δεδομένα.",
  },
  { id: "regions", name: "Περιοχές (IVF)", about: "Το k-means χωρίζει τα προφίλ σε περιοχές και ψάχνουμε στις πιο κοντινές." },
  {
    id: "learned_regions",
    name: "Περιοχές με μάθηση",
    about: "Ένας ταξινομητής προβλέπει σε ποιες περιοχές βρίσκονται οι απαντήσεις.",
  },
  {
    id: "ivf_pq",
    name: "IVF-PQ",
    about:
      "Ίδιες περιοχές, αλλά κάθε προφίλ συμπιέζεται σε λίγους αριθμούς. Οι καλύτεροι υποψήφιοι ξαναελέγχονται με τα πλήρη στοιχεία τους από τον δίσκο.",
  },
] as const;

export function fastestAt(methods: Measurement[], method: string, recall = TARGET_RECALL) {
  return methods.filter((row) => row.method === method && row.recall >= recall).sort((a, b) => a.ms - b.ms)[0];
}

export function linesOf(methods: Measurement[], method: string) {
  const lines = new Map<number | undefined, Measurement[]>();
  for (const row of methods.filter((candidate) => candidate.method === method).sort((a, b) => a.ms - b.ms)) {
    lines.set(row.settings.parts, [...(lines.get(row.settings.parts) ?? []), row]);
  }
  return [...lines.values()];
}

export function logScale(values: number[], start: number, end: number) {
  const low = Math.floor(Math.log10(Math.min(...values)));
  const high = Math.max(Math.ceil(Math.log10(Math.max(...values))), low + 1);
  const ticks = Array.from({ length: high - low + 1 }, (_, i) => Number((10 ** (low + i)).toPrecision(1)));
  return { ticks, at: (value: number) => start + ((Math.log10(value) - low) / (high - low)) * (end - start) };
}
