export const FILTERS = ["type", "sector", "region", "skill", "cluster", "source"] as const;
export type FilterName = (typeof FILTERS)[number];

export const PAGE_SIZE = 20;

export function apiQuery(params: URLSearchParams) {
  const query = new URLSearchParams();
  const text = params.get("q")?.trim().slice(0, 200);
  if (text) query.set("q", text);
  if (text && params.get("side") === "need") query.set("side", "need");
  for (const name of FILTERS) {
    for (const value of params.getAll(name)) query.append(name, value);
  }
  query.set("page", String(currentPage(params)));
  query.set("pageSize", String(PAGE_SIZE));
  return query.toString();
}

export function currentPage(params: URLSearchParams) {
  const page = Number(params.get("page"));
  return Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1;
}

export function toggleFilter(params: URLSearchParams, name: FilterName, value: string) {
  const next = new URLSearchParams(params);
  const values = next.getAll(name);
  next.delete(name);
  next.delete("page");
  const kept = values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
  for (const v of kept) next.append(name, v);
  return next;
}

export function withPage(params: URLSearchParams, page: number) {
  const next = new URLSearchParams(params);
  if (page > 1) next.set("page", String(page));
  else next.delete("page");
  return next;
}
