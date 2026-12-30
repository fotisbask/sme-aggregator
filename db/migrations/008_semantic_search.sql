CREATE EXTENSION IF NOT EXISTS vector;

ALTER TYPE ml_scenario ADD VALUE 'search_index';

CREATE TABLE search_terms (
  term text PRIMARY KEY,
  idf  double precision NOT NULL
);

CREATE TABLE profile_terms (
  term       text NOT NULL REFERENCES search_terms (term) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  weight     double precision NOT NULL,
  PRIMARY KEY (term, profile_id)
);

CREATE INDEX profile_terms_profile_idx ON profile_terms (profile_id);

CREATE TABLE profile_embeddings (
  profile_id uuid PRIMARY KEY REFERENCES profiles (id) ON DELETE CASCADE,
  text_hash  text NOT NULL,
  offer      vector(384) NOT NULL,
  need       vector(384)
);

CREATE TABLE query_background (
  model  text PRIMARY KEY,
  vector vector(384) NOT NULL
);
