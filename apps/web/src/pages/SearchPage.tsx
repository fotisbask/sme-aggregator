import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../api.ts";
import { Filters } from "../components/Filters.tsx";
import { ProfileRow } from "../components/ProfileRow.tsx";
import { Empty, ErrorMessage, Loading } from "../components/Status.tsx";
import { apiQuery, currentPage, FILTERS, PAGE_SIZE, toggleFilter, withPage } from "../filters.ts";
import { countProfiles, formatNumber } from "../labels.ts";

const SIDES = [
  { value: "offer", label: "Ποιος το προσφέρει" },
  { value: "need", label: "Ποιος το χρειάζεται" },
];

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get("q") ?? "");
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => setText(params.get("q") ?? ""), [params]);

  const query = apiQuery(params);
  const facets = useQuery({ queryKey: ["facets"], queryFn: api.facets });
  const clusters = useQuery({ queryKey: ["clusters"], queryFn: api.clusters });
  const results = useQuery({
    queryKey: ["profiles", query],
    queryFn: () => api.profiles(query),
    placeholderData: keepPreviousData,
  });

  const activeFilters = FILTERS.reduce((sum, name) => sum + params.getAll(name).length, 0);
  const page = currentPage(params);
  const lastPage = Math.max(1, Math.ceil((results.data?.total ?? 0) / PAGE_SIZE));

  const search = (event: FormEvent) => {
    event.preventDefault();
    const next = withPage(params, 1);
    if (text.trim()) next.set("q", text.trim());
    else next.delete("q");
    setParams(next);
  };

  const side = params.get("side") === "need" ? "need" : "offer";
  const chooseSide = (value: string) => {
    const next = withPage(params, 1);
    if (value === "need") next.set("side", "need");
    else next.delete("side");
    setParams(next, { preventScrollReset: true });
  };

  return (
    <div className="container page">
      <title>Αναζήτηση | Ταίρι</title>
      <h1>Αναζήτηση</h1>
      <form className="search-form" role="search" onSubmit={search}>
        <label htmlFor="search" className="visually-hidden">
          Τι ψάχνεις;
        </label>
        <input
          id="search"
          type="search"
          maxLength={200}
          placeholder="π.χ. θέλω φωτογραφίες για τα προϊόντα μου"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="button">
          Αναζήτηση
        </button>
      </form>
      {params.get("q") && (
        <div className="side-choice" role="group" aria-label="Τι ψάχνεις">
          {SIDES.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={side === value} onClick={() => chooseSide(value)}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="search-layout">
        <aside aria-label="Φίλτρα">
          <button
            type="button"
            className="button secondary filters-button"
            aria-expanded={filtersOpen}
            aria-controls="filters"
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            Φίλτρα{activeFilters > 0 && ` (${activeFilters})`}
          </button>
          <div id="filters" className={filtersOpen ? "filters open" : "filters"}>
            {activeFilters > 0 && (
              <Link className="clear-filters" to={params.get("q") ? `?${new URLSearchParams({ q: params.get("q")! })}` : "?"}>
                Καθαρισμός φίλτρων
              </Link>
            )}
            {facets.data && (
              <Filters
                facets={facets.data}
                clusters={clusters.data ?? []}
                params={params}
                onToggle={(name, value) => setParams(toggleFilter(params, name, value), { preventScrollReset: true })}
              />
            )}
          </div>
        </aside>

        <section aria-label="Αποτελέσματα" aria-busy={results.isFetching}>
          {results.isPending && <Loading label="Αναζήτηση" />}
          {results.error && <ErrorMessage error={results.error} />}
          {results.data && (
            <>
              <p className="result-count" role="status">
                {countProfiles(results.data.total)}
              </p>
              {results.data.items.length === 0 && (
                <Empty title="Κανένα προφίλ δεν ταιριάζει">
                  <p>Βγάλε κάποιο φίλτρο ή περίγραψε αλλιώς αυτό που ψάχνεις.</p>
                </Empty>
              )}
              {results.data.items.map((profile) => (
                <ProfileRow key={profile.id} profile={profile} />
              ))}
              {lastPage > 1 && (
                <nav className="pagination" aria-label="Σελίδες">
                  {page > 1 && (
                    <Link className="button secondary" to={`?${withPage(params, page - 1)}`}>
                      Προηγούμενη
                    </Link>
                  )}
                  <span>
                    Σελίδα {formatNumber(page)} από {formatNumber(lastPage)}
                  </span>
                  {page < lastPage && (
                    <Link className="button secondary" to={`?${withPage(params, page + 1)}`}>
                      Επόμενη
                    </Link>
                  )}
                </nav>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
