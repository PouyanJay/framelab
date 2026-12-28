-- New public connector database only. No copy of the private Studio is needed.
CREATE TABLE studio_defaults (owner TEXT PRIMARY KEY, preferences TEXT NOT NULL);
CREATE TABLE release_jobs (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, payload TEXT NOT NULL,
 state TEXT NOT NULL, updated TEXT NOT NULL, video TEXT
);
CREATE INDEX queue_per_owner ON release_jobs(owner,updated DESC);
CREATE TABLE members (
 id TEXT PRIMARY KEY, credential TEXT UNIQUE, public_key BLOB,
 counter INTEGER NOT NULL DEFAULT 0, generation INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sessions (
 digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
);
CREATE INDEX session_ttl ON sessions(expires);
CREATE INDEX session_owner ON sessions(owner);
CREATE TABLE challenges (
 digest TEXT PRIMARY KEY, action TEXT NOT NULL, challenge TEXT NOT NULL,
 owner TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX challenge_ttl ON challenges(expires);
CREATE TABLE throttle (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX throttle_ttl ON throttle(expires);

