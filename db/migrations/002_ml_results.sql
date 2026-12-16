-- Αποτελέσματα Spark. Το Spark γράφει εδώ και το API μόνο διαβάζει.
-- Κάθε εκτέλεση έχει δικό της run_id: όσο γράφεται μια νέα,
-- το API συνεχίζει να δείχνει την προηγούμενη επιτυχημένη.

CREATE TYPE ml_scenario AS ENUM ('similarity', 'matchmaking', 'clustering');

CREATE TABLE ml_runs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scenario    ml_scenario NOT NULL,
  status      run_status NOT NULL DEFAULT 'running',
  params      jsonb NOT NULL DEFAULT '{}',  -- π.χ. {"k": 12}
  metrics     jsonb NOT NULL DEFAULT '{}',  -- π.χ. {"silhouette": ...}
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  error       text,
  CHECK (status <> 'succeeded' OR finished_at IS NOT NULL)
);

CREATE TABLE similar_profiles (
  run_id             bigint NOT NULL REFERENCES ml_runs (id) ON DELETE CASCADE,
  profile_id         uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  rank               smallint NOT NULL CHECK (rank > 0),
  similar_profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  score              double precision NOT NULL,
  PRIMARY KEY (run_id, profile_id, rank),
  UNIQUE (run_id, profile_id, similar_profile_id),
  CHECK (profile_id <> similar_profile_id)
);

CREATE TABLE potential_partners (
  run_id          bigint NOT NULL REFERENCES ml_runs (id) ON DELETE CASCADE,
  profile_id      uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  rank            smallint NOT NULL CHECK (rank > 0),
  partner_id      uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  score           double precision NOT NULL,
  -- Η εξήγηση της πρότασης, και προς τις δύο κατευθύνσεις
  partner_offers  text[] NOT NULL DEFAULT '{}',  -- όσα χρειάζομαι και τα έχει ο partner
  partner_needs   text[] NOT NULL DEFAULT '{}',  -- όσα χρειάζεται ο partner και τα έχω εγώ
  PRIMARY KEY (run_id, profile_id, rank),
  UNIQUE (run_id, profile_id, partner_id),
  CHECK (profile_id <> partner_id)
);

CREATE TABLE clusters (
  run_id     bigint NOT NULL REFERENCES ml_runs (id) ON DELETE CASCADE,
  cluster_id integer NOT NULL,
  label      text NOT NULL,
  top_terms  text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (run_id, cluster_id)
);

CREATE TABLE cluster_assignments (
  run_id     bigint NOT NULL,
  profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  cluster_id integer NOT NULL,
  PRIMARY KEY (run_id, profile_id),
  FOREIGN KEY (run_id, cluster_id) REFERENCES clusters (run_id, cluster_id) ON DELETE CASCADE
);

-- Η τελευταία επιτυχημένη εκτέλεση κάθε σεναρίου
CREATE VIEW current_ml_runs AS
SELECT DISTINCT ON (scenario) scenario, id AS run_id, finished_at
FROM ml_runs
WHERE status = 'succeeded'
ORDER BY scenario, finished_at DESC, id DESC;
