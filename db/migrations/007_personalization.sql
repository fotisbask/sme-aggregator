ALTER TYPE ml_scenario ADD VALUE 'personalization';

ALTER TABLE users ADD COLUMN personalized boolean NOT NULL DEFAULT true;

CREATE TABLE profile_views (
  user_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  profile_id     uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  views          integer NOT NULL DEFAULT 1 CHECK (views > 0),
  last_viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, profile_id)
);

CREATE TABLE personal_recommendations (
  run_id             bigint NOT NULL REFERENCES ml_runs (id) ON DELETE CASCADE,
  user_id            uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  rank               smallint NOT NULL CHECK (rank > 0),
  profile_id         uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  score              double precision NOT NULL,
  because_profile_id uuid REFERENCES profiles (id) ON DELETE CASCADE,
  PRIMARY KEY (run_id, user_id, rank),
  UNIQUE (run_id, user_id, profile_id)
);

CREATE INDEX personal_recommendations_user_idx ON personal_recommendations (user_id);
