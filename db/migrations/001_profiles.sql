-- Ενιαίο repository: πηγές, προφίλ, ιστορικό συγχρονισμών

CREATE TYPE profile_type AS ENUM ('sme', 'young_entrepreneur', 'freelancer');
CREATE TYPE sync_mode    AS ENUM ('full', 'incremental');
CREATE TYPE run_status   AS ENUM ('running', 'succeeded', 'failed');

CREATE TABLE sources (
  id       smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key      text NOT NULL UNIQUE,          -- αυτό που μπαίνει στο /sync/{source}
  name     text NOT NULL,
  url      text NOT NULL,
  enabled  boolean NOT NULL DEFAULT true
);

CREATE TABLE profiles (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Προέλευση
  source_id      smallint NOT NULL REFERENCES sources (id),
  external_id    text NOT NULL,           -- το ID του προφίλ στην αρχική πλατφόρμα
  profile_url    text NOT NULL,           -- link στο αρχικό προφίλ

  -- Κοινός πυρήνας
  type           profile_type NOT NULL,
  name           text NOT NULL CHECK (btrim(name) <> ''),
  description    text NOT NULL DEFAULT '',
  sector         text,                    -- NULL όταν δεν το δίνει η πηγή
  region         text,
  services       text[] NOT NULL DEFAULT '{}',
  skills_offered text[] NOT NULL DEFAULT '{}',  -- τι προσφέρω
  skills_needed  text[] NOT NULL DEFAULT '{}',  -- τι ψάχνω

  -- Προαιρετικά
  languages      text[] NOT NULL DEFAULT '{}',
  keywords       text[] NOT NULL DEFAULT '{}',
  company_size   text,
  public_contact jsonb NOT NULL DEFAULT '{}',   -- μόνο δημόσια στοιχεία
  attributes     jsonb NOT NULL DEFAULT '{}',   -- ό,τι ειδικό έχει κάθε πηγή

  -- Συγχρονισμός
  content_hash      text NOT NULL,        -- αλλάζει μόνο αν άλλαξε το περιεχόμενο
  is_active         boolean NOT NULL DEFAULT true,  -- false αν χάθηκε από την πηγή
  source_updated_at timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  -- Το κλειδί του upsert: το ίδιο προφίλ της ίδιας πηγής υπάρχει μία φορά
  UNIQUE (source_id, external_id)
);

CREATE INDEX profiles_type_idx   ON profiles (type);
CREATE INDEX profiles_sector_idx ON profiles (sector);
CREATE INDEX profiles_region_idx ON profiles (region);
CREATE INDEX profiles_skills_idx ON profiles USING gin (skills_offered);

CREATE TABLE sync_runs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id   smallint NOT NULL REFERENCES sources (id),
  mode        sync_mode NOT NULL,
  status      run_status NOT NULL DEFAULT 'running',
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  inserted    integer NOT NULL DEFAULT 0,
  updated     integer NOT NULL DEFAULT 0,
  unchanged   integer NOT NULL DEFAULT 0,
  rejected    integer NOT NULL DEFAULT 0, -- δεν πέρασαν το validation
  error       text
);

CREATE INDEX sync_runs_source_idx ON sync_runs (source_id, started_at DESC);
