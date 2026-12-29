CREATE TYPE user_role AS ENUM ('user', 'admin');

CREATE TABLE users (
  id              uuid PRIMARY KEY,
  email_index     bytea NOT NULL UNIQUE,
  email_encrypted bytea NOT NULL,
  password_hash   text NOT NULL,
  role            user_role NOT NULL DEFAULT 'user',
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE bookmarks (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, profile_id)
);

ALTER TABLE profiles ADD COLUMN owner_id uuid REFERENCES users (id) ON DELETE CASCADE;

CREATE INDEX profiles_owner_idx ON profiles (owner_id) WHERE owner_id IS NOT NULL;
