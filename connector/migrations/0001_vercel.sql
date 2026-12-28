-- Apply in a dedicated Neon database. Idempotent bootstrap, in one transaction.
SELECT pg_advisory_xact_lock(716302419);
CREATE SCHEMA IF NOT EXISTS framelab;
CREATE TABLE IF NOT EXISTS framelab.studio_defaults (
  owner text PRIMARY KEY, preferences text NOT NULL
);
CREATE TABLE IF NOT EXISTS framelab.release_jobs (
  id text PRIMARY KEY, owner text NOT NULL, payload text NOT NULL,
  state text NOT NULL, updated text NOT NULL, video text
);
CREATE INDEX IF NOT EXISTS queue_per_owner ON framelab.release_jobs(owner, updated DESC);
CREATE TABLE IF NOT EXISTS framelab.members (
  id text PRIMARY KEY, credential text UNIQUE, public_key bytea,
  counter bigint NOT NULL DEFAULT 0, generation integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS framelab.sessions (
  digest text PRIMARY KEY, owner text NOT NULL REFERENCES framelab.members(id) ON DELETE CASCADE,
  expires bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS session_ttl ON framelab.sessions(expires);
CREATE INDEX IF NOT EXISTS session_owner ON framelab.sessions(owner);
CREATE TABLE IF NOT EXISTS framelab.challenges (
  digest text PRIMARY KEY, action text NOT NULL, challenge text NOT NULL,
  owner text NOT NULL, expires bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS challenge_ttl ON framelab.challenges(expires);
CREATE TABLE IF NOT EXISTS framelab.throttle (
  bucket text PRIMARY KEY, hits integer NOT NULL, expires bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS throttle_ttl ON framelab.throttle(expires);
CREATE TABLE IF NOT EXISTS framelab.oauth (
  name text COLLATE "C" PRIMARY KEY, value text NOT NULL, expires bigint
);
CREATE INDEX IF NOT EXISTS oauth_ttl ON framelab.oauth(expires);
CREATE TABLE IF NOT EXISTS framelab.schema_version (version integer PRIMARY KEY);
INSERT INTO framelab.schema_version(version) VALUES (1) ON CONFLICT DO NOTHING;
