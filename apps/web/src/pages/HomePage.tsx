import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api.ts";
import { ForYou } from "../components/ForYou.tsx";
import { MatchCircles } from "../components/MatchCircles.tsx";
import { countProfiles, formatPercent, sectorLabel, TYPE_PLURALS } from "../labels.ts";

const TYPES = [
  { type: "sme", text: "Ξενώνες, οινοποιεία, βιοτεχνίες, καταστήματα" },
  { type: "young_entrepreneur", text: "Startups που ψάχνουν συνεργάτες και πελάτες" },
  { type: "freelancer", text: "Developers, designers, λογιστές, μεταφραστές" },
] as const;

export function HomePage() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const { data: matches = [] } = useQuery({ queryKey: ["best-matches"], queryFn: api.bestMatches });
  const { data: facets } = useQuery({ queryKey: ["facets"], queryFn: api.facets });
  const [featured, ...others] = matches;

  const search = (event: FormEvent) => {
    event.preventDefault();
    navigate(text.trim() ? `/search?${new URLSearchParams({ q: text.trim() })}` : "/search");
  };

  return (
    <>
      <title>Ταίρι | Συνεργάτες που έχουν αυτό που σου λείπει</title>
      <section className="container hero">
        <div className="hero-text">
          <h1>Βρες ποιος έχει αυτό που σου λείπει</h1>
          <p className="lead">
            Επιχειρήσεις, startups και freelancers από πολλές πλατφόρμες σε ένα μέρος. Συγκρίνουμε τι προσφέρει ο ένας με τι
            ψάχνει ο άλλος.
          </p>
          <form className="search-form" role="search" onSubmit={search}>
            <label htmlFor="home-search" className="visually-hidden">
              Αναζήτηση
            </label>
            <input
              id="home-search"
              type="search"
              maxLength={200}
              placeholder="π.χ. σχεδιασμός ιστοσελίδας"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button type="submit" className="button">
              Αναζήτηση
            </button>
          </form>
        </div>
        {featured && <MatchCircles match={featured} />}
      </section>

      <ForYou />

      <section className="band">
        <div className="container type-links">
          {TYPES.map(({ type, text: description }) => {
            const count = facets?.type.find((option) => option.value === type)?.count;
            return (
              <Link key={type} to={`/search?type=${type}`}>
                <h2>{TYPE_PLURALS[type]}</h2>
                <p>{description}</p>
                <span>{count === undefined ? "Δες τα προφίλ" : `Δες ${countProfiles(count)}`}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {others.length > 0 && (
        <section className="container page">
          <h2>Ταιριάσματα που ωφελούν και τους δύο</h2>
          <p className="section-intro">Καθένας έχει κάτι που ψάχνει ο άλλος.</p>
          <ul className="match-list">
            {others.map(({ first, second, score, firstOffers, secondOffers }) => (
              <li key={first.id}>
                <div>
                  <Link to={`/profiles/${first.id}`}>{first.name}</Link>
                  <p>{first.sector && sectorLabel(first.sector)}</p>
                  <span className="skill offer">{firstOffers.join(", ")}</span>
                </div>
                <strong className="score">{formatPercent(score)}</strong>
                <div>
                  <Link to={`/profiles/${second.id}`}>{second.name}</Link>
                  <p>{second.sector && sectorLabel(second.sector)}</p>
                  <span className="skill offer">{secondOffers.join(", ")}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
